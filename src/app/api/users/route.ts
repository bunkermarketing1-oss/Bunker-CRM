import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireAdmin } from "@/lib/auth";
import { ROLES, isClientRole, isRoleAllowedForUser } from "@/lib/roles";
import { createUserRoleSchema, updateUserSchema, USER_ACTION } from "@/lib/validations/users";
import { deleteUser, updateUserAccess, UserAccessError } from "@/services/users.service";
import { clientBelongsToOrg } from "@/lib/validation-helpers";
import { getSupabaseAdmin } from "@/lib/supabase";
import type { Prisma } from "@prisma/client";
import { publicErrorMessage } from "@/lib/public-error";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { user, errorResponse } = await requireAuth(req);
    if (errorResponse) return errorResponse;

    const { searchParams } = new URL(req.url);
    const clientId = searchParams.get("clientId");
    const scope = searchParams.get("scope"); // "client" | "bunker" | "all"

    const where: Prisma.UserWhereInput = {
      memberships: {
        some: {
          organizationId: user!.organizationId,
        },
      },
    };

    // Client Portal Users can ONLY list users associated with their own client
    if (user!.isClientUser) {
      if (!user!.clientId) {
        return NextResponse.json({ success: true, users: [] });
      }
      where.clientId = user!.clientId;
      where.isActive = true;
    } else {
      // Bunker Staff
      if (clientId) {
        const belongs = await clientBelongsToOrg(user!.organizationId, clientId);
        if (!belongs) {
          return NextResponse.json(
            { success: false, error: "Cliente no pertenece a su organización." },
            { status: 404 }
          );
        }
        where.clientId = clientId;
      } else if (scope === "client") {
        where.clientId = { not: null };
      } else if (scope === "bunker") {
        where.clientId = null;
        where.isActive = true;
      }
    }

    const users = await prisma.user.findMany({
      where,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        clientId: true,
        isActive: true,
        createdAt: true,
        client: {
          select: {
            id: true,
            name: true,
            companyName: true,
          },
        },
      },
      orderBy: { name: "asc" },
    });

    return NextResponse.json({ success: true, users });
  } catch (error) {
    console.error("GET /api/users error:", error);
    return NextResponse.json(
      { success: false, error: "Error al consultar usuarios." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    // Administradores de Bunker o Dueños de Empresa Cliente pueden dar de alta usuarios
    const { user, errorResponse } = await requireAuth(req);
    if (errorResponse) return errorResponse;

    if (user!.isClientUser && !user!.isClientOwner) {
      return NextResponse.json(
        { success: false, error: "No tienes permisos para crear usuarios en este espacio." },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const { email, password, name, role, clientId } = body;

    if (!email || typeof email !== "string" || !email.includes("@")) {
      return NextResponse.json(
        { success: false, error: "Correo electrónico no válido." },
        { status: 400 }
      );
    }

    if (!name || typeof name !== "string" || name.trim().length < 2) {
      return NextResponse.json(
        { success: false, error: "El nombre debe contener al menos 2 caracteres." },
        { status: 400 }
      );
    }

    const cleanEmail = email.trim().toLowerCase();
    const parsedRole = createUserRoleSchema.safeParse(role || undefined);
    if (!parsedRole.success) {
      return NextResponse.json({ success: false, error: "Rol inválido." }, { status: 400 });
    }
    let cleanRole = parsedRole.data ?? (clientId ? ROLES.CLIENT : ROLES.ADMIN);

    // Resolver clientId objetivo con seguridad multi-tenant
    let targetClientId: string | null = null;
    if (user!.isClientUser) {
      // Un Dueño de Empresa Cliente solo puede crear usuarios Asesores para su propia empresa
      if (!user!.clientId) {
        return NextResponse.json(
          { success: false, error: "Tu cuenta de usuario no está asociada a ninguna empresa." },
          { status: 403 }
        );
      }
      targetClientId = user!.clientId;
      cleanRole = ROLES.CLIENT;
    } else if (isClientRole(cleanRole)) {
      if (!clientId || typeof clientId !== "string") {
        return NextResponse.json(
          { success: false, error: "Debe especificar el cliente (empresa) al que pertenecerá el usuario con rol CLIENT." },
          { status: 400 }
        );
      }

      const belongs = await clientBelongsToOrg(user!.organizationId, clientId);
      if (!belongs) {
        return NextResponse.json(
          { success: false, error: "El cliente especificado no pertenece a su organización." },
          { status: 404 }
        );
      }
      targetClientId = clientId;
    }
    if (!isRoleAllowedForUser(cleanRole, targetClientId)) {
      return NextResponse.json(
        { success: false, error: "Un usuario de Bunker solo puede tener rol ADMIN." },
        { status: 400 }
      );
    }

    // Check if email already exists in local DB
    const existingDb = await prisma.user.findFirst({
      where: { email: cleanEmail },
    });
    if (existingDb) {
      return NextResponse.json(
        { success: false, error: "Ya existe un usuario registrado con este correo electrónico." },
        { status: 409 }
      );
    }

    // Provision user in Supabase Auth securely (CSPRNG en vez de Math.random)
    const supabaseAdmin = getSupabaseAdmin();
    if (password !== undefined && password !== null && password !== "") {
      if (typeof password !== "string" || password.length < 8) {
        return NextResponse.json(
          { success: false, error: "La contraseña debe tener al menos 8 caracteres." },
          { status: 400 }
        );
      }
    }
    const securePassword =
      typeof password === "string" && password.length >= 8
        ? password
        : `Bk!${randomBytes(12).toString("base64url")}9`;

    const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email: cleanEmail,
      password: securePassword,
      email_confirm: true,
      user_metadata: {
        name: name.trim(),
        role: cleanRole,
        clientId: targetClientId,
      },
    });

    if (authError || !authData.user) {
      console.error("Error creating user in Supabase Auth:", authError);
      const isDuplicate = authError?.message?.toLowerCase().includes("already");
      return NextResponse.json(
        {
          success: false,
          error: isDuplicate
            ? "Ya existe una cuenta registrada con este correo electrónico."
            : "No se pudo crear la cuenta en el proveedor de autenticación.",
        },
        { status: isDuplicate ? 409 : 400 }
      );
    }

    // Create user record in Prisma DB and link to organization
    const newUser = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email: cleanEmail,
          name: name.trim(),
          passwordHash: "managed_by_supabase_auth",
          role: cleanRole,
          clientId: targetClientId,
          supabaseAuthId: authData.user.id,
          isActive: true,
        },
      });

      await tx.organizationMember.create({
        data: {
          organizationId: user!.organizationId,
          userId: created.id,
          role: cleanRole,
        },
      });

      await tx.auditLog.create({
        data: {
          organizationId: user!.organizationId,
          userId: user!.id,
          action: "user_created",
          entityType: "User",
          entityId: created.id,
          detailsJson: JSON.stringify({
            email: cleanEmail,
            role: cleanRole,
            clientId: targetClientId,
          }),
        },
      });

      return created;
    });

    return NextResponse.json(
      {
        success: true,
        user: {
          id: newUser.id,
          name: newUser.name,
          email: newUser.email,
          role: newUser.role,
          clientId: newUser.clientId,
          isActive: newUser.isActive,
        },
        tempPassword: securePassword,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/users error:", error);
    const message = publicErrorMessage(error, "Error al registrar usuario.");
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  try {
    const { user, errorResponse } = await requireAdmin(req);
    if (errorResponse) return errorResponse;

    const parsed = updateUserSchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Datos inválidos." },
        { status: 400 }
      );
    }
    const { id, isActive, role, action } = parsed.data;

    const targetUser = await prisma.user.findFirst({
      where: {
        id,
        memberships: {
          some: { organizationId: user!.organizationId },
        },
      },
    });

    if (!targetUser) {
      return NextResponse.json(
        { success: false, error: "Usuario no encontrado en su organización." },
        { status: 404 }
      );
    }

    // Action: Generate password recovery link
    if (action === USER_ACTION.RESET_PASSWORD) {
      const supabaseAdmin = getSupabaseAdmin();
      const { data: linkData, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
        type: "recovery",
        email: targetUser.email,
      });

      if (linkError) {
        return NextResponse.json(
          { success: false, error: linkError.message || "Error al generar enlace de restablecimiento." },
          { status: 500 }
        );
      }

      await prisma.auditLog.create({
        data: {
          organizationId: user!.organizationId,
          userId: user!.id,
          action: "password_reset_requested",
          entityType: "User",
          entityId: targetUser.id,
          detailsJson: JSON.stringify({ email: targetUser.email }),
        },
      });

      return NextResponse.json({
        success: true,
        message: "Enlace de recuperación generado con éxito.",
        recoveryUrl: linkData?.properties?.action_link || null,
      });
    }

    const updated = await updateUserAccess(user!.organizationId, user!.id, targetUser.id, { isActive, role });
    return NextResponse.json({ success: true, user: updated });
  } catch (error) {
    if (error instanceof UserAccessError) {
      return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    }
    console.error("PUT /api/users error:", error);
    return NextResponse.json(
      { success: false, error: "Error al actualizar usuario." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { user, errorResponse } = await requireAdmin(req);
    if (errorResponse) return errorResponse;

    const { searchParams } = new URL(req.url);
    const idFromQuery = searchParams.get("id");
    const body = await req.json().catch(() => ({}));
    const id = idFromQuery || body?.id;

    if (!id || typeof id !== "string") {
      return NextResponse.json(
        { success: false, error: "ID de usuario requerido para eliminar." },
        { status: 400 }
      );
    }

    const result = await deleteUser(user!.organizationId, user!.id, id);
    return NextResponse.json({
      success: true,
      message: `Usuario ${result.deletedEmail} eliminado exitosamente.`,
      ...result,
    });
  } catch (error) {
    if (error instanceof UserAccessError) {
      return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    }
    console.error("DELETE /api/users error:", error);
    const message = publicErrorMessage(error, "Error al eliminar usuario.");
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
