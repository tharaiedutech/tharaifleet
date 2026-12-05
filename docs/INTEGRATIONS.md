# External integrations (stub adapters)

Every external system sits behind a TypeScript interface. A **stub** implementation returns
realistic fake data and makes no network calls. To connect a real provider:

1. Implement the interface in the same folder, e.g. `apps/api/src/integrations/vahan/acme-vahan.ts`.
2. Add a `case` in that folder's `create…Provider()` factory.
3. Set the env switch in `apps/api/.env` (e.g. `VAHAN_PROVIDER=acme`) plus the provider's keys.
   Keep the keys in `.env`, never in the database.

| Integration | Interface | File | Env switch | Used by | Status |
|---|---|---|---|---|---|
| Vahan RC details | `VahanProvider.fetch(regNo)` | `integrations/vahan/vahan.ts` | `VAHAN_PROVIDER` | Add Vehicle → *Fetch Vehicle Details* | Stub (Phase 1) |
| Sarathi DL | `SarathiProvider.fetch(licenseNo, dob)` | `integrations/sarathi/sarathi.ts` | `SARATHI_PROVIDER` | Add Driver → *Fetch Driver Details*, row action *Verify licence* | Stub (Phase 1) |
| e-Challan | `EChallanProvider.verify()`, `fetchChallans(regNo)` | `integrations/echallan/echallan.ts` | `ECHALLAN_PROVIDER` | Traffic Fines → *Verify*, *Sync Challans* (upserts by challan no) | Stub (Phase 1) |
| BPCL fuel card | CSV importer now; `FuelCardProvider` later | `integrations/fuel-card/` | `FUELCARD_PROVIDER` | Fuel → BPCL | Phase 2 |
| GPS vendors | `GpsAdapter` (`parsePush` / `pull`) | `integrations/gps/adapters.ts` | per vendor: GPS Vendors → Data Feed Adapter | Live Tracking, GPS KM on trip end | **Generic JSON push is real**; Simulator for demo (`GPS_SIMULATOR=off` to disable) |
| SMS / WhatsApp / Email | `MessageProvider` (`ConsoleProvider` stub, `DisabledProvider`) | `integrations/messaging/providers.ts` | `SMS_PROVIDER`, `WHATSAPP_PROVIDER`, `EMAIL_PROVIDER` (`console` / `off`) | Alert scheduler digests → `NotificationDelivery` outbox | Phase 5 ✔ (stub) |

## GPS push feed

Set the vendor's adapter to **Generic JSON push**. The GPS Vendors list then shows a copyable push URL and feed token. The vendor (or a small relay script) POSTs positions:

```
POST https://<your-server>/api/v1/gps/ingest/<vendorId>
x-feed-token: <token>
Content-Type: application/json

[{ "imei": "864200000000000", "lat": 11.0168, "lng": 76.9558, "ts": "2026-12-05T08:15:00+05:30", "speed": 32, "heading": 90, "ignition": true }]
```

Positions are matched to GPS devices by IMEI. Unknown IMEIs are reported back and ignored. For a vendor with its own payload format, add an adapter with a `parsePush()` that maps their JSON. For a vendor that must be polled, implement `pull()`.

Fetched data only **pre-fills the form**. The user reviews it and saves, so a wrong provider
response never overwrites records silently. "Verify licence" refreshes only expiry and licence
fields, never the driver's name or gender.

## Messaging providers (SMS / WhatsApp / Email)

The daily alert run (07:00 IST, or **Settings → Alert Settings → Run alerts now**) raises in-app notifications for Admin and Manager. For every rule with SMS, WhatsApp or Email switched on, it also sends **one digest per rule per channel** to the phones and emails set on that rule.

- Every send is written to `NotificationDelivery`, with status SENT or FAILED and the provider reference. The outbox table on the Alert Settings page shows it.
- The default `console` provider only prints the message in the API log. Nothing leaves the server.
- To go live, implement `MessageProvider.send(to, subject, text)` for your gateway in `providers.ts`. Examples are MSG91 or Gupshup for SMS and WhatsApp (DLT-registered templates), or SMTP or SES for email. Then register it in `createProvider()` and set the matching env var.
- Set `ALERT_SCHEDULER=off` to stop the automatic daily run, for example on a second API instance.
