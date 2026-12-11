/** The shareable cards (the session card, a trophy's card): one size, one frame, drawn and shared on the device. */
export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350;

export function cssColour(name: string): string {
  return (
    getComputedStyle(document.documentElement).getPropertyValue(name).trim() ||
    '#888'
  );
}

/** Sizes the canvas and draws the frame every card shares – background, card, DiceBuddy mark – in the theme's colours. */
export function cardFrame(
  canvas: HTMLCanvasElement,
): CanvasRenderingContext2D | null {
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.fillStyle = cssColour('--background');
  context.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  context.fillStyle = cssColour('--card');
  context.beginPath();
  context.roundRect(60, 60, CARD_WIDTH - 120, CARD_HEIGHT - 120, 48);
  context.fill();
  context.fillStyle = cssColour('--accent');
  context.font = 'bold 44px system-ui, sans-serif';
  context.fillText('DiceBuddy', 120, 160);
  return context;
}

/**
 * Shares the card as a PNG where the device can share files, and saves it as a download otherwise (or when sharing is
 * cancelled). Nothing is uploaded. Resolves to what happened, undefined when no image could be made.
 */
export async function shareCard(
  canvas: HTMLCanvasElement,
  name: string,
  title: string,
): Promise<'shared' | 'downloaded' | undefined> {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/png'),
  );
  if (!blob) return undefined;
  const file = new File(
    [blob],
    `dicebuddy-${name.replace(/[^\p{L}\p{N}]+/gu, '-')}.png`,
    { type: 'image/png' },
  );
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return 'shared';
    } catch {
      // Cancelled or refused: fall through to the download.
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}
