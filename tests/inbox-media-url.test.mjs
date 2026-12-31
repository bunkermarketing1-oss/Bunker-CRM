import test from "node:test";
import assert from "node:assert/strict";
import { classifyInboxMediaUrl, formatMessagePreview } from "../src/lib/inbox-media-url.ts";

test("notas de voz de Messenger en cdn.fbsbx.com (.ogg y audioclip-.mp4) se clasifican como audio, nunca como imagen", () => {
  assert.equal(
    classifyInboxMediaUrl("https://cdn.fbsbx.com/v/t59.3654-21/988414927_n.ogg/audioclip-1798395436000-32847.ogg?ccb=1-7"),
    "audio"
  );
  assert.equal(
    classifyInboxMediaUrl("https://cdn.fbsbx.com/v/t59.3654-21/971638398_n.mp4/audioclip-1798053672000-25797.mp4?ccb=1-7"),
    "audio"
  );
});

test("URLs sin extensión de Instagram Direct (lookaside.fbsbx.com/ig_messaging_cdn) se marcan como meta_dynamic para soportar foto, video y audio", () => {
  assert.equal(
    classifyInboxMediaUrl("https://lookaside.fbsbx.com/ig_messaging_cdn/?asset_id=18664897351007671&signature=Ab2xOGUc"),
    "meta_dynamic"
  );
});

test("fotos de Messenger en scontent.fbcdn.net siguen siendo imágenes y videos .mp4 son videos", () => {
  assert.equal(
    classifyInboxMediaUrl("https://scontent-iad6-1.xx.fbcdn.net/v/t1.15752-9/958086270_n.jpg?_nc_cat=100"),
    "image"
  );
  assert.equal(
    classifyInboxMediaUrl("https://video-iad3-1.xx.fbcdn.net/v/t42.3356-2/12345_n.mp4?efg=abc"),
    "video"
  );
  assert.equal(
    classifyInboxMediaUrl("https://exhwropgwwaeybzfeyei.supabase.co/storage/v1/object/public/inbox-media/org/inbound/123.mp4"),
    "video"
  );
});

test("documentos PDF en cdn.fbsbx.com se clasifican como archivo y no como imagen", () => {
  assert.equal(
    classifyInboxMediaUrl("https://cdn.fbsbx.com/v/t59.2708-21/12345_contrato.pdf?oh=abc"),
    "file"
  );
});

test("enlaces de Reels y posts de Instagram se reconocen como instagram_link", () => {
  assert.equal(classifyInboxMediaUrl("https://www.instagram.com/reel/Dhjq-sSSK4h/"), "instagram_link");
  assert.equal(classifyInboxMediaUrl("https://www.instagram.com/p/C9abc123/"), "instagram_link");
});

test("la vista previa de la lista reemplaza URLs crudas y marcadores técnicos por etiquetas claras", () => {
  assert.equal(
    formatMessagePreview("https://lookaside.fbsbx.com/ig_messaging_cdn/?asset_id=123"),
    "Archivo multimedia"
  );
  assert.equal(
    formatMessagePreview("Tú: https://exhwropgwwaeybzfeyei.supabase.co/storage/v1/object/public/inbox-media/a.mp4"),
    "Tú: Video"
  );
  assert.equal(
    formatMessagePreview("https://www.instagram.com/reel/Dhjq-sSSK4h/"),
    "Reel compartido en Instagram"
  );
  assert.equal(
    formatMessagePreview("Mira esta foto\nhttps://scontent.xx.fbcdn.net/a.jpg"),
    "Mira esta foto"
  );
});
