# Better Emoji

## [View the Website](https://emoji.bestcodes.dev)

An Emoji Kitchen browser: pick two emoji and get Google's mashup of them.

I made it because emojikitchen.dev loads really slowly on my phone. This version is one small HTML file on first load, fetches each emoji's mashup list only when you need it, and shows every mashup emojikitchen.dev does (~147k).

Pick an emoji on the left to see all of its mashups in the middle, pick one on the right to get the big version, then copy or save it at any size.

## Run it

```bash
bun install
bun run data
bun run dev
```

`bun run build` outputs a static site to `dist/`. Built with Solid 2, Tailwind and shadcn/ui styles. Mashup data comes from [xsalazar/emoji-kitchen-backend](https://github.com/xsalazar/emoji-kitchen-backend).
