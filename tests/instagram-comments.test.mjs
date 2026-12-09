import test from "node:test";
import assert from "node:assert/strict";
import { parseInstagramCommentEvents } from "../src/lib/instagram-comments.ts";

const payload = (changes, object = "instagram") => ({ object, entry: [{ id: "IG1", changes }] });

test("un comentario de un cliente se convierte en evento", () => {
  const events = parseInstagramCommentEvents(
    payload([{ field: "comments", value: { id: "c1", text: " Cuánto cuesta? ", from: { id: "U1", username: "ana" } } }])
  );
  assert.deepEqual(events, [
    { accountExternalId: "IG1", commentId: "c1", text: "Cuánto cuesta?", authorId: "U1", authorUsername: "ana", parentId: null },
  ]);
});

test("se ignoran los comentarios de la propia cuenta, otros campos y otros objetos", () => {
  assert.equal(parseInstagramCommentEvents(payload([{ field: "comments", value: { id: "c2", text: "gracias", from: { id: "IG1" } } }])).length, 0);
  assert.equal(parseInstagramCommentEvents(payload([{ field: "mentions", value: { id: "c3", from: { id: "U1" } } }])).length, 0);
  assert.equal(parseInstagramCommentEvents(payload([{ field: "comments", value: { id: "c4", from: { id: "U1" } } }], "page")).length, 0);
});

test("un comentario sin texto y una respuesta a otro comentario se conservan", () => {
  const [event] = parseInstagramCommentEvents(
    payload([{ field: "comments", value: { id: "c5", parent_id: "c1", from: { id: "U2" } } }])
  );
  assert.equal(event.text, "[Comentario sin texto]");
  assert.equal(event.parentId, "c1");
});
