# Dwellune Design System

Reusable storefront foundations for Dwellune, a Pakistani home décor brand. The approved gold-and-olive vector carries the line “The Details That Make a Home.”

## Preview

Run `python3 -m http.server 8000` from the repository root and open http://localhost:8000. The catalog example uses sample prices and a local demo interaction.

## Reuse in Next.js

Import `assets/fonts.css`, `tokens.css`, and `components.css` in that order from the root layout. Use `preview.css` and `preview.js` only for the reference page. Copy `assets/dwellune.svg` to your app's public assets or import it using your build setup. The licensed Latin font subsets are embedded in the font stylesheet and require no runtime third-party requests.

| Role | Choice |
| --- | --- |
| Editorial display | Newsreader |
| Prices, forms, actions, admin | Instrument Sans |
| Brand surfaces | Warm cream and soft white |
| Primary actions | Antique gold with soft white text |
| Functional text | Soft black or muted brown |
| Highlights | Accent yellow and pale yellow surfaces |
| Decoration | Leaf olive and warm sand |

Use the full lockup on light surfaces at sizes where the tagline remains readable. Leave clear space of at least one capital D around it. Use antique gold for buttons, links, and focus. Pair yellow highlight surfaces with dark text. Keep sand accents decorative. Use the control border token for input boundaries. Errors and stock states include visible text.

## Scope

The preview covers color roles, typography, button and field states, product information, and shopping feedback. It is the reference for the first Next.js storefront screens. The checkout, inventory, and order workflows belong to the application build.

## Development

See the [storefront development guide](docs/storefront-development.md) for setup, security checks, and local previews.
