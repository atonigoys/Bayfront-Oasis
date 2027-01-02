# Placeholder photography

These images are stock photographs from [Unsplash](https://unsplash.com), used under the
[Unsplash License](https://unsplash.com/license). They are placeholders that show how the
website looks with photography in place. **They are not photographs of Bayfront Oasis.**

## Still shown on the live site

These three are still in use, because no photograph of the venue has been chosen for them yet:

| File | Where it shows | Now | Recommended replacement |
|---|---|---|---|
| `event-wedding.jpg` | Weddings: page banner, Events list, home page | 1600 × 1068 | Landscape, 2400 × 1600 or larger |
| `event-anniversary.jpg` | Anniversaries: the same places, **and the Events page banner** | 1600 × 1068 | Landscape, 2400 × 1600 or larger |
| `event-corporate.jpg` | Corporate gatherings: the same places | 1600 × 1068 | Landscape, 2400 × 1600 or larger |

Choose photographs with the subject near the middle: on a phone held upright the banner shows
the middle of the picture, as an upright 2:3 crop.

## How to replace one

The easy way, with no code: upload the venue's own photograph in the dashboard.

- Hero, About and section images: **Dashboard → Website**
- Event category images: **Dashboard → Website → Events**
- Gallery: **Dashboard → Website → Gallery**
- Menu items: **Dashboard → Menu**

The dashboard's launch checklist lists every image slot that still uses a placeholder.
Photographs uploaded there are shown as uploaded, so save them at about 2400 pixels wide
(WebP or JPEG, under about 500 KB) before uploading.

The other way, for a photograph kept in this folder (or in `../venue/`):

1. Save the new photograph over the old one, with the same file name.
2. Run `.\run.cmd images`. It makes the smaller copies each screen size uses (in `../r/`) and
   updates `src/lib/image-manifest.json`. The copies get new file names, so browsers that
   kept the old ones fetch the new ones.
3. Commit the photograph, the new copies and the manifest together, then publish as usual.

`.\run.cmd build` runs step 2 by itself, and `.\run.cmd test` fails if the copies are out of date.
