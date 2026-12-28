# Design

Two worlds, one joke. The page starts as a friendly chess toy and becomes analog horror.

**Friendly** (`:root`, `.friendly`): flat mint `#8fd0a2`, cream paper, terracotta board, Anybody for headings. Used for the first two moves and for the handover page, because that page is sincere.

**Evil** (`.evil`): black void. The board and face lose their colour; only the red hoodie, lasers and burnt notation keep it. Red `#ff2d1c` is never decoration.

- **Evil type:** Tinos Bold (Times metrics), uppercase, set 2.5x too wide and squeezed to `scaleX(.4)`. It un-squeezes only for ROOK.
- **Body:** Schibsted Grotesk. **Handwriting:** Gochi Hand, scoresheet and notation only.
- **Tape shader** (`src/scene.js`): column smear, tearing, grain, scanlines, crushed blacks. Glitch rises with lasers and landing rooks.
- **The villain:** an original cartoon, never a photo. Long pale face, thin glasses, goatee, red hoodie. In the dark it stares at the camera, never blinks, moves at 12 fps, and gets closer every turn.
- **The turn:** exposure blows out, hard cut to black, eyes first, then the face. One flash, no strobing. Reduced motion skips the flash, shake and glitch.
- **System card:** photocopied grey paper.
