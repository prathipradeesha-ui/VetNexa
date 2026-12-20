# WhatsApp consultation messages

VetNexa can send pet owners WhatsApp messages about their consultations:

| When                                               | Message                                    |
| -------------------------------------------------- | ------------------------------------------ |
| The vet confirms a consultation                    | Confirmation with the date and time        |
| The vet moves it to a new date or time             | The new date and time                      |
| The vet cancels it, or the owner cancels it        | Cancellation (a confirmation for an owner) |
| 24 hours before a confirmed consultation (default) | Reminder                                   |

Emails are sent as before; WhatsApp messages are an extra, and they never replace an email.

Messages are sent through the **WhatsApp Business Platform (Cloud API)** from Meta, the official
way for a business to send WhatsApp messages. Nothing is sent unless the server has been set up
with your own Meta details (below), and nothing is ever marked as delivered unless WhatsApp
reports it.

## Who receives them

- Only **pet owners** (the account that booked the consultation) who switched on **Send me
  WhatsApp messages** under **My account**. It is off until they switch it on, because WhatsApp
  requires the person's agreement.
- Messages go to the **mobile number on the owner's account** (a Sri Lankan number such as
  `0771234567`, sent to WhatsApp as `94771234567`). Without a valid mobile number nothing is
  sent, and the consultation page says why.

## How it works

1. When something happens (confirm, move, cancel), VetNexa writes the message to the
   `WhatsAppMessage` table first, then sends it in the background. A slow or failing WhatsApp
   service never delays or breaks the booking.
2. Every 30 seconds the API sends waiting messages and queues reminders for confirmed
   consultations that start within the reminder window. Each appointment time gets one reminder;
   moving the appointment arms a new one, and a reminder for a cancelled or moved appointment is
   not sent.
3. **Problems that may pass** (rate limits, WhatsApp busy or unreachable) are tried again after
   1, 5, 15 and 60 minutes, five tries in all, then marked **Not delivered**.
4. **Problems that will not pass** (invalid number, a number not on the test list, a template
   that is not approved, a rejected token) are marked **Not delivered** straight away, with
   WhatsApp's reason.
5. A message that was being sent when the server stopped is marked **Not delivered** rather than
   sent again, so the owner never gets the same message twice.
6. **Delivery reports:** WhatsApp tells VetNexa when a message was delivered, read or failed, by
   calling `/api/webhooks/whatsapp`. VetNexa checks the report's signature with your app secret
   and refuses any report that is not signed, so no one can fake a delivery.

The consultation page shows each message and its status to both the owner and the vet:

| Status                                       | Meaning                                                                      |
| -------------------------------------------- | ---------------------------------------------------------------------------- |
| Waiting to be sent                           | In the queue, or waiting to be tried again                                   |
| Sent to WhatsApp, delivery not confirmed yet | WhatsApp accepted it; no delivery report yet (always so without the webhook) |
| Delivered / Read                             | WhatsApp reported it                                                         |
| Not delivered                                | Failed, with the reason                                                      |
| Not sent                                     | Never sent, with the reason (e.g. WhatsApp not set up, no mobile number)     |

## Setting it up with Meta's free test number

You need a Facebook account. Meta's test number is free and can message up to five phone numbers
that you verify yourself. Meta's own guide:
<https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started>.

1. **Create an app.** At <https://developers.facebook.com/apps> create an app of type
   **Business** and add the **WhatsApp** product. Meta creates a test business number.
2. **Add your own phone as a recipient.** In **WhatsApp → API Setup**, under **To**, add your
   WhatsApp number and enter the code WhatsApp sends you. Only verified numbers can receive
   messages from the test number (otherwise WhatsApp answers with error `131030`, shown in VetNexa
   as "Not delivered").
3. **Note the Phone number ID** shown on the same page (a long number, not the phone number).
4. **Create a permanent token.** In **Business settings → System users**, add a system user, give
   it the app with **whatsapp_business_messaging** permission, and generate a token. (The
   temporary token on the API Setup page stops working after 24 hours.)
5. **Create the four message templates** under **WhatsApp Manager → Message templates**, category
   **Utility**, language **English**, with the names and texts below. Wait until each one is
   **Approved**.
6. **Put the details in `.env`** (never in a file that is committed):

   ```env
   WHATSAPP_ENABLED=true
   WHATSAPP_PHONE_NUMBER_ID=<the Phone number ID>
   WHATSAPP_ACCESS_TOKEN=<the system user token>
   ```

   Then restart the API (`docker compose up -d api`). The API log says `WhatsApp messages are on`.

7. **Switch it on as the owner:** sign in as a pet owner whose account has your verified mobile
   number, open **My account** and tick **Send me WhatsApp messages**. Book a consultation, and
   confirm it as the vet.

### Delivery reports (optional)

Without this step messages are still sent, and show as "Sent to WhatsApp, delivery not confirmed
yet".

1. Add to `.env`: `WHATSAPP_APP_SECRET` (from **App settings → Basic → App secret**) and
   `WHATSAPP_WEBHOOK_VERIFY_TOKEN` (any long random text you choose), then restart the API.
2. Make VetNexa reachable over `https`, for example with the share link
   (`scripts/share-link.ps1`). Its address changes every time it starts.
3. In **WhatsApp → Configuration → Webhook**, enter the callback URL
   `https://<your address>/api/webhooks/whatsapp` and the same verify token, then subscribe to the
   **messages** field.

### Message templates

The values are filled in by VetNexa in this order. Dates and times are Sri Lanka time, for
example `Mon, 21 Dec 2026, 10:30 am`.

**`vetnexa_consultation_confirmed`** – owner's first name, pet, `visit in person` or
`video consultation`, vet, date and time

```text
Hello {{1}}, {{4}} has confirmed the {{3}} for {{2}} on {{5}} (Sri Lanka time). You can see the details in your VetNexa account.
```

**`vetnexa_consultation_rescheduled`** – owner's first name, pet, vet, new date and time, type

```text
Hello {{1}}, {{3}} has moved the {{5}} for {{2}} to {{4}} (Sri Lanka time). You can see the details in your VetNexa account.
```

**`vetnexa_consultation_cancelled`** – owner's first name, pet, vet, date and time,
`the veterinarian` or `you`

```text
Hello {{1}}, the consultation for {{2}} with {{3}} on {{4}} was cancelled by {{5}}. You can book a new one in your VetNexa account.
```

**`vetnexa_consultation_reminder`** – owner's first name, pet, type, vet, date and time

```text
Hello {{1}}, this is a reminder that {{2}} has a {{3}} with {{4}} on {{5}} (Sri Lanka time). You can see the details in your VetNexa account.
```

Other names or languages can be set with `WHATSAPP_TEMPLATE_*` and `WHATSAPP_TEMPLATE_LANGUAGE`;
the values must stay in the same order.

## Settings

| Variable                                                                                                                    | Default                  | Meaning                                            |
| --------------------------------------------------------------------------------------------------------------------------- | ------------------------ | -------------------------------------------------- |
| `WHATSAPP_ENABLED`                                                                                                          | `false`                  | Nothing is sent unless `true`                      |
| `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`                                                                         | –                        | Required when enabled                              |
| `WHATSAPP_APP_SECRET`, `WHATSAPP_WEBHOOK_VERIFY_TOKEN`                                                                      | –                        | Delivery reports; without them reports are refused |
| `WHATSAPP_API_VERSION`                                                                                                      | `v23.0`                  | Cloud API version                                  |
| `WHATSAPP_TEMPLATE_LANGUAGE`                                                                                                | `en`                     | Template language code                             |
| `WHATSAPP_TEMPLATE_CONFIRMED`, `WHATSAPP_TEMPLATE_RESCHEDULED`, `WHATSAPP_TEMPLATE_CANCELLED`, `WHATSAPP_TEMPLATE_REMINDER` | `vetnexa_consultation_…` | Template names                                     |
| `WHATSAPP_REMINDER_HOURS_BEFORE`                                                                                            | `24`                     | Hours before a confirmed appointment (1–72)        |

The token and secrets are only read from the environment. They are never logged, and error
messages from WhatsApp are cleaned of anything that looks like a token before they are stored.

## Limits

- The free test number only reaches the five numbers verified in the Meta app. Messaging any
  owner needs a verified Meta business, a real business phone number and a payment method; Meta
  charges for utility template messages (see
  <https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing>). This is
  future work.
- Owners cannot reply to the messages through VetNexa; replies stay in the business's WhatsApp.
- Delivery reports need a public `https` address. The share link's address changes on each start,
  so the webhook URL in Meta must be updated each time.
- The automated tests use a pretend WhatsApp service inside the tests; they check VetNexa's own
  handling, not a real delivery.
