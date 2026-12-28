# Publishing to the Microsoft Store

Based on [Microsoft Store Policies](https://learn.microsoft.com/en-us/windows/apps/publish/store-policies) version 7.20, read on December 28, 2026. This is a working checklist, not legal advice, and Microsoft makes the final decision.

## What you do

1. **Open an account.** Go to [storedeveloper.microsoft.com](https://storedeveloper.microsoft.com), choose an **individual** account and verify your identity. It is free.
2. **Reserve a name** in Partner Center (Apps and games, New product, MSIX or PWA app). It must be unique and must not be a description or contain keywords (10.1.1), so "IPTV Player" is a poor choice and probably taken.
3. **Copy three values** from Product management, Product identity into [`desktop/store.json`](../desktop/store.json), with the name you reserved:

   | store.json | Partner Center |
   | --- | --- |
   | `name` | The reserved name |
   | `identityName` | Package/Identity/Name |
   | `publisher` | Package/Identity/Publisher (starts with `CN=`) |
   | `publisherDisplayName` | Package/Properties/PublisherDisplayName |

   Pushing that change adds `Microsoft-Store-upload-<version>.appx` to the newest release. It is only for uploading: Windows will not install it until Microsoft has signed it.
4. **Fill in the submission** using the sections below, then submit.

You also need a **support email address** that you are happy to show publicly.

## Submission answers

| Page | Answer |
| --- | --- |
| Pricing and availability | Free. All markets, or start with your own country. |
| Category | Entertainment |
| Personal information | **Yes.** Paste the text of [`privacy.md`](../web/src/legal/privacy.md) or link to a public copy. |
| Support contact | Your support email |
| Age rating | Answer the questionnaire yourself and truthfully. The app has no content, chat, sharing, purchases, ads, gambling or location. It **does** play internet video chosen by the user from their own provider, so say so if asked about unrestricted or streamed content. |
| Package | The `.appx` from the release |
| `runFullTrust` reason | See below |
| Store listing | [`listing.md`](listing.md), [`logo-300x300.png`](logo-300x300.png), [`screenshots/`](screenshots) |
| License terms | Paste [`terms.md`](../web/src/legal/terms.md) |

**Reason for runFullTrust:**

> This is a desktop app built with Electron, which needs full trust to run. It starts a background process that only this PC can reach, to connect to the TV provider the user enters. It does not need administrator rights, change Windows settings, or install drivers or services.

**Notes for certification:**

> No subscription is needed for testing. On the first screen, choose "Add demo account", then open "Demo". It has live channels with a guide, movies and series, all playing test videos included in the app. To test the add-account form, any wrong login shows the error handling.
>
> The app is a player only. It includes no channels, playlists or provider addresses, and does not sell or link to any provider. Users must confirm they are authorised to use a subscription before adding it. The privacy policy, terms and licenses are under Accounts, "About, privacy and terms".

## How the rules are met

| Rule | In the app |
| --- | --- |
| 10.1 Accurate listing | The listing states that a subscription is needed and none is included |
| 10.2.2, 10.2.3 No added code | Nothing is downloaded and run; updates come only from the Store |
| 10.2.4 Dependency disclosed first | First line of the description |
| 10.2.7 Clean uninstall | Removing the app also removes its data; tested on every release |
| 10.3 Testable | Built-in demo account |
| 10.5.1 Privacy policy | In the app and in the submission |
| 10.5.4 Secure storage | AES-256-GCM, with the key protected by Windows |
| 10.6 Capabilities | Only `runFullTrust` |
| 10.8, 10.10 Purchases, ads | None |
| 11.2 Rights to content | Own icon and test videos; open-source licenses listed in the app |
| 11.11.3 Mature content | Only reachable by signing in with an existing provider account |

Every build is also run through Microsoft's Windows App Certification Kit. Version 1.0.0 passes. It notes one optional item, "Blocked executables", which comes from Electron itself; mention it only if a reviewer asks.

**The Store edition has no ESPN features.** They use feeds ESPN has not documented for others, and the terms of its owner, Disney, forbid automated access without written permission. Offering that to the public could break 11.2. The build leaves the code out completely, and stops if any is left. Bringing it back would need written permission or a licensed sports data service.

## Know before you submit

- **IPTV apps get extra attention** because many are used for piracy. Never show real channels, logos or providers in the listing, and never recommend a provider in reviews or support.
- **Keep it a hobby or change the account.** Earning money from the app needs a company account (10.14).
- **Video formats.** The app plays H.264 and AAC through Electron, which includes its own decoders. Those formats are patented, and licenses can be the distributor's responsibility when an app gets many users. Ask a lawyer if it takes off.
- **Keep it current.** Update Electron regularly for security fixes, and update the privacy policy before changing what the app does with information.
- **Do not make the ESPN version public.** The installer on the releases page is for your own use.
