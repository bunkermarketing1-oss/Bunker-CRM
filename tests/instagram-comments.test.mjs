import test from "node:test";
import assert from "node:assert/strict";
import { parseInstagramCommentEvents, parseFacebookCommentEvents } from "../src/lib/instagram-comments.ts";

const payload = (changes, object = "instagram") => ({ object, entry: [{ id: "IG1", changes }] });

test("un comentario de un cliente se convierte en evento", () => {
  const events = parseInstagramCommentEvents(
    payload([{ field: "comments", value: { id: "c1", text: " Cuánto cuesta? ", from: { id: "U1", username: "ana" } } }])
  );
  assert.deepEqual(events, [
    { network: "instagram", accountExternalId: "IG1", commentId: "c1", text: "Cuánto cuesta?", authorId: "U1", authorUsername: "ana", parentId: null },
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

const pagePayload = (changes) => ({ object: "page", entry: [{ id: "PG1", changes }] });

test("un comentario nuevo en una publicación de Facebook se convierte en evento", () => {
  const events = parseFacebookCommentEvents(
    pagePayload([{ field: "feed", value: { item: "comment", verb: "add", comment_id: "p_c1", message: "Precio?", from: { id: "U9", name: "Gaby" } } }])
  );
  assert.equal(events.length, 1);
  assert.equal(events[0].network, "facebook");
  assert.equal(events[0].commentId, "p_c1");
  assert.equal(events[0].authorUsername, "Gaby");
});

test("en Facebook se ignoran ediciones, borrados, reacciones y comentarios de la propia Página", () => {
  const base = { item: "comment", comment_id: "p_c2", from: { id: "U9", name: "Gaby" } };
  assert.equal(parseFacebookCommentEvents(pagePayload([{ field: "feed", value: { ...base, verb: "edited" } }])).length, 0);
  assert.equal(parseFacebookCommentEvents(pagePayload([{ field: "feed", value: { ...base, verb: "remove" } }])).length, 0);
  assert.equal(parseFacebookCommentEvents(pagePayload([{ field: "feed", value: { item: "reaction", verb: "add", from: { id: "U9" } } }])).length, 0);
  assert.equal(parseFacebookCommentEvents(pagePayload([{ field: "feed", value: { ...base, verb: "add", from: { id: "PG1" } } }])).length, 0);
  assert.equal(parseFacebookCommentEvents({ object: "instagram", entry: [] }).length, 0);
});
