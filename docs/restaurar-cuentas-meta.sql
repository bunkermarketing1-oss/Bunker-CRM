-- Vuelve a asignar cada cuenta a su marca. Ejecutar DESPUÉS de reconectar Meta en Configuración → Conexiones.
UPDATE "ConnectedAccount" AS c
SET "clientId" = v.client_id
FROM (VALUES
  ('facebook_page', '294412963746416', '3ae9fb3c-ec3e-4d7f-89ea-aa5c7cb6b666'), -- Bunker Creative Agency
  ('instagram_business', '17841464217195350', '3ae9fb3c-ec3e-4d7f-89ea-aa5c7cb6b666'), -- @bunkercreativeagency
  ('instagram_business', '17841474753324900', 'a0e851c9-bb79-400c-860b-9f0a1e6d4b26'), -- @mayraalejandraranch
  ('instagram_business', '17841400353364903', '6dc7aa89-6a31-4320-9811-2d253e24fad7'), -- @regalfurnituredfw
  ('instagram_business', '17841405603779688', 'da8cc2b3-4d11-462e-840a-6ebbd1379be9'), -- @reyesprintingembroidery
  ('facebook_page', '685472584647973', 'a0e851c9-bb79-400c-860b-9f0a1e6d4b26'), -- Mayra Alejandra Ranch
  ('facebook_page', '808679539201763', '6dc7aa89-6a31-4320-9811-2d253e24fad7'), -- Regal Furniture
  ('facebook_page', '185203318760760', 'da8cc2b3-4d11-462e-840a-6ebbd1379be9') -- Reyes Printing and Embroidery
) AS v(account_type, external_id, client_id)
WHERE c."accountType" = v.account_type AND c."externalId" = v.external_id;
