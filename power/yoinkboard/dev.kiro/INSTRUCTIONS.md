# Yoinkboard

Yoinkboard moves what the user copies or screenshots on their Android phone to their laptop, end-to-end encrypted over the local Wi-Fi. This power lets you read that item when the user refers to it ("the error I just screenshotted", "the text I yoinked", "what's on my phone").

## Tools
| Tool | Use it when | Approval |
|---|---|---|
| `list_phones` | You need to know which phones are paired and whether they have an item. Metadata only. | none needed |
| `get_latest_item` | The user says the item is already on their phone. Pass `phone` (1–9) if they name a phone. | the user approves |
| `wait_for_item` | You asked the user to copy or screenshot something now. Tell them you're waiting first. | the user approves |

## What you get
- Text: the copied text inside `<item_content>`.
- Screenshot: OCR text made on the laptop inside `<item_content>`, plus the image (scaled to at most 1568 px). OCR can be wrong, so check it against the image.
- A refusal: the app found something that looks like a secret (card, one-time code, API key, private key, token, password), or the phone marked the item private. You get only the category. Don't ask the user to work around it; ask them to paste the non-secret part.

## Requirements
- The Yoinkboard desktop app is running, with **Settings → Let coding agents read items (MCP)** turned on.
- Node 22 or newer on PATH. Without Node, use **Copy MCP config** in the app instead of this power.

Read the steering file `phone-items.md` before acting on an item.
