# Points Helper for Aeroplan

A Chrome extension that checks your Aeroplan eStore points will track at Amazon.ca, Walmart.ca and other eStore partner stores, and flags items that won't earn before you buy.

### [➜ Install from the Chrome Web Store](https://chromewebstore.google.com/detail/ekngfhnjmlapahlimppmandopdncagbg?utm_source=github&utm_medium=referral&utm_campaign=readme)

Free. Works in Chrome, Edge, Brave and Arc. It's still in beta, so please report anything that doesn't work.

[![Buy me a coffee](https://img.shields.io/badge/Buy_me_a_coffee-0F6E56?style=for-the-badge&logo=kofi&logoColor=white)](https://ko-fi.com/pointshelper)

**[What's next](https://pointshelper.github.io/points-helper/)**: requests and what's being worked on.

**[r/PointsHelper](https://www.reddit.com/r/PointsHelper/)**: updates, questions, tips and store requests on Reddit.

## Supported stores

| | | |
|---|---|---|
| <img src="site/stores/amazon.png" width="16" height="16" alt=""> Amazon.ca | <img src="site/stores/apple.png" width="16" height="16" alt=""> Apple *(beta)* | <img src="site/stores/bestbuy.png" width="16" height="16" alt=""> Best Buy |
| <img src="site/stores/decathlon.png" width="16" height="16" alt=""> Decathlon | <img src="site/stores/gap.png" width="16" height="16" alt=""> Gap | <img src="site/stores/hm.png" width="16" height="16" alt=""> H&M |
| <img src="site/stores/lego.png" width="16" height="16" alt=""> LEGO | <img src="site/stores/lululemon.png" width="16" height="16" alt=""> Lululemon | <img src="site/stores/marriott.png" width="16" height="16" alt=""> Marriott *(beta)* |
| <img src="site/stores/oldnavy.png" width="16" height="16" alt=""> Old Navy | <img src="site/stores/samsung.png" width="16" height="16" alt=""> Samsung | <img src="site/stores/sephora.png" width="16" height="16" alt=""> Sephora |
| <img src="site/stores/uniqlo.png" width="16" height="16" alt=""> Uniqlo | <img src="site/stores/walmart.png" width="16" height="16" alt=""> Walmart.ca | <img src="site/stores/wellca.png" width="16" height="16" alt=""> Well.ca |

Beta stores work too: they're waiting for a first order's points to confirm them. Want another store? [Request it](https://github.com/pointshelper/points-helper/issues/new?template=store_request.yml).

## Report a bug or ask for a store

[Open an issue](https://github.com/pointshelper/points-helper/issues/new/choose) and pick a template:

- **Bug report**: something didn't work or looked wrong.
- **Store request**: an eStore retailer you'd like supported.
- **Idea**: anything else that would make it better.

Already requested? Add a 👍 to the issue instead of opening a new one.

No GitHub account? Post in [r/PointsHelper](https://www.reddit.com/r/PointsHelper/), email **pointshelper.support@gmail.com** or use the Feedback button in the extension.

**Please don't post order numbers, addresses or screenshots with personal details.** Issues are public.

## Privacy

- It only runs on the stores it supports. Chrome doesn't let it see any other site.
- Every store is optional, Amazon.ca and Walmart.ca included: your browser asks before it allows them, either all at once from the welcome page or the popup's "Allow all stores", or one at a time the first time you use each.
- Everything it saves (activation times, your order log, points you mark as arrived) stays in your browser. You can download the order log as a file and import it again; the file stays on your computer.
- It sends nothing anywhere: no accounts, no analytics, no servers.
- It never changes links or tracking. It only reads them to tell you whether points will track.

## The code

The [`extension`](extension) folder has the code for the version on the Chrome Web Store (0.2.6), so you can check what it does. It's shared for transparency, not as open source.

Not affiliated with Aeroplan or Air Canada.
