# brand/: the only fox images (Saul, 2026-10-10, T635)

**Rule:** never use an emoji or a generic, redrawn fox as a logo, icon or avatar for any Fox product or integration. Use only the files in this folder (copied byte-exact from Saul's Desktop `MF\Assets`). Scripts resize these files; they never draw a fox, and never enlarge a file beyond its real size.

| File | Size | Background | Use |
|---|---|---|---|
| `fox-head-150x157.png` | 150 x 157 | transparent | the brand fox head at its own size |
| `fox-head-square-157.png` | 157 x 157 | transparent | favicons, small icons |
| `fox-head-square-512.png` | 512 x 512 | transparent | icons up to 512 |
| `fox-head-on-dark-1200.png` | 1200 x 1200 | dark brand background | app / store icons, OG cards |
| `fox-head.svg` | 512 x 512 vector | transparent | the same fox head as a vector (traced from fox-head-square-512.png in T761; byte-identical to foxapis.com and getfoxchat.com brand/fox-head.svg). `node brand/make-n8n-icon.cjs` writes the node and credential icons from it, flat, never redrawn |
| `foxy-avatar-192x241.png` | 192 x 241 | transparent | Foxy, the chat operator (fox with glasses): avatars only |

A fox emoji inside a sentence of copy is not a logo and is allowed; a fox emoji standing where a logo, icon, avatar or favicon belongs is not.
