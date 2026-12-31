import test from "node:test";
import assert from "node:assert/strict";
import {
  composeMetaMessageBody,
  extractMetaGraphMessageContent,
  extractMetaWebhookContent,
  isMetaPlaceholderBody,
} from "../src/lib/meta-attachments.ts";

test("webhook de Instagram extrae tarjetas template (elements) en vez de guardar solo [TEMPLATE]", () => {
  const extracted = extractMetaWebhookContent({
    sender: { id: "user1" },
    recipient: { id: "ig1" },
    timestamp: 1700000000,
    message: {
      mid: "m_1",
      attachments: [
        {
          type: "template",
          payload: {
            generic: {
              elements: [
                {
                  title: "Promoción de Verano",
                  image_url: "https://scontent.cdninstagram.com/v/promo.jpg",
                  default_action: { url: "https://www.instagram.com/reel/ABC123/" },
                },
              ],
            },
          },
        },
      ],
    },
  });

  assert.deepEqual(extracted.textLines, ["Promoción de Verano"]);
  assert.deepEqual(extracted.mediaUrls, [
    "https://scontent.cdninstagram.com/v/promo.jpg",
    "https://www.instagram.com/reel/ABC123/",
  ]);
});

test("webhook extrae respuestas a historias (reply_to.story.url) y múltiples adjuntos", () => {
  const extracted = extractMetaWebhookContent({
    sender: { id: "user1" },
    recipient: { id: "ig1" },
    timestamp: 1700000000,
    message: {
      mid: "m_2",
      text: "Me interesa",
      reply_to: { story: { url: "https://lookaside.fbsbx.com/ig_messaging_cdn/?asset_id=999" } },
      attachments: [
        { type: "image", payload: { url: "https://lookaside.fbsbx.com/ig_messaging_cdn/?asset_id=1" } },
        { type: "video", payload: { url: "https://lookaside.fbsbx.com/ig_messaging_cdn/?asset_id=2" } },
      ],
    },
  });

  assert.equal(extracted.mediaUrls.length, 3);
  assert.ok(extracted.textLines.includes("Me interesa"));
});

test("sincronización de Graph API recupera video_data, story, sticker y shares en vez de [Mensaje multimedia]", () => {
  const igStory = extractMetaGraphMessageContent({
    id: "ig_1",
    created_time: "2026-12-30T02:08:20Z",
    story: { reply_to: { link: "https://lookaside.fbsbx.com/ig_messaging_cdn/?asset_id=555" } },
  });
  assert.equal(
    composeMetaMessageBody(igStory, igStory.mediaUrls),
    "Respondió a una historia:\nhttps://lookaside.fbsbx.com/ig_messaging_cdn/?asset_id=555"
  );

  const messengerVideo = extractMetaGraphMessageContent({
    id: "fb_1",
    created_time: "2026-12-30T10:00:00Z",
    attachments: {
      data: [{ mime_type: "video/mp4", video_data: { url: "https://video.xx.fbcdn.net/clip.mp4" } }],
    },
  });
  assert.equal(
    composeMetaMessageBody(messengerVideo, messengerVideo.mediaUrls),
    "https://video.xx.fbcdn.net/clip.mp4"
  );

  const messengerShare = extractMetaGraphMessageContent({
    id: "fb_2",
    created_time: "2026-12-30T15:55:48Z",
    shares: {
      data: [{ name: "Video compartido", link: "https://www.instagram.com/reel/Dhg0Nn0vDmp/" }],
    },
  });
  assert.equal(
    composeMetaMessageBody(messengerShare, messengerShare.mediaUrls),
    "Video compartido\nhttps://www.instagram.com/reel/Dhg0Nn0vDmp/"
  );

  const messengerSticker = extractMetaGraphMessageContent({
    id: "fb_3",
    created_time: "2026-12-30T16:00:00Z",
    sticker: "https://scontent.xx.fbcdn.net/v/sticker.png",
  });
  assert.equal(
    composeMetaMessageBody(messengerSticker, messengerSticker.mediaUrls),
    "https://scontent.xx.fbcdn.net/v/sticker.png"
  );
});

test("sincronización extrae generic_template de Instagram (título, foto y CTA) y detecta marcadores reparables", () => {
  const tplMsg = extractMetaGraphMessageContent({
    id: "ig_tpl",
    created_time: "2026-12-31T04:16:59Z",
    attachments: {
      data: [
        {
          generic_template: {
            title: "Aquí va la guía",
            media_url: "https://scontent.cdninstagram.com/v/guia.jpg",
            cta: [{ title: "Leer", url: "https://my.manychat.com/r?x=1", type: "web_url" }],
          },
        },
      ],
    },
  });

  assert.deepEqual(tplMsg.textLines, ["Aquí va la guía"]);
  assert.deepEqual(tplMsg.mediaUrls, [
    "https://scontent.cdninstagram.com/v/guia.jpg",
    "https://my.manychat.com/r?x=1",
  ]);
  assert.equal(isMetaPlaceholderBody("[Mensaje multimedia]"), true);
  assert.equal(isMetaPlaceholderBody("[TEMPLATE]"), true);
  assert.equal(isMetaPlaceholderBody("Hola mundo"), false);
});
