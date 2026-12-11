import type { SequentialReport } from '@/engine/sequential';

export const CERTIFICATE_WIDTH = 1080;
export const CERTIFICATE_HEIGHT = 1350;

export interface CertificateText {
  readonly heading: string;
  readonly date: string;
  readonly name: string;
  readonly faces: string;
  readonly verdict: string;
  readonly sentence: string;
  readonly stats: readonly (readonly [string, string])[];
  readonly chart: string;
  readonly faceLabels: readonly string[];
  readonly footer: string;
}

function cssColour(name: string, fallback: string): string {
  return (
    getComputedStyle(document.documentElement).getPropertyValue(name).trim() ||
    fallback
  );
}

/** Lines of at most `width` pixels in the context's current font. */
function wrap(
  context: CanvasRenderingContext2D,
  text: string,
  width: number,
): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && context.measureText(candidate).width > width) {
      lines.push(line);
      line = word;
    } else line = candidate;
  }
  if (line) lines.push(line);
  return lines;
}

/** Draws a die's fairness report card in the current theme: verdict, figures and every face with its interval. */
export function drawCertificate(
  canvas: HTMLCanvasElement,
  report: SequentialReport,
  colour: string | undefined,
  text: CertificateText,
): void {
  const W = CERTIFICATE_WIDTH;
  const H = CERTIFICATE_HEIGHT;
  canvas.width = W;
  canvas.height = H;
  const context = canvas.getContext('2d');
  if (!context) return;
  const background = cssColour('--background', '#fafafa');
  const foreground = cssColour('--foreground', '#18181b');
  const muted = cssColour('--muted-foreground', '#52525b');
  const mutedFill = cssColour('--muted', '#f1f1f3');
  const border = cssColour('--border', '#e4e4e7');
  const accent = cssColour('--accent', '#4f46e5');
  const card = cssColour('--card', '#ffffff');
  const often = cssColour('--series-2', '#c75b00');
  const rarely = cssColour('--series-1', '#0072b2');
  const bar = cssColour('--chart-bar', '#8a8a93');
  const font = (weight: number, size: number) =>
    `${weight} ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  const left = 120;
  const right = W - 120;

  context.fillStyle = background;
  context.fillRect(0, 0, W, H);
  context.fillStyle = card;
  context.strokeStyle = border;
  context.lineWidth = 2;
  context.beginPath();
  context.roundRect(60, 60, W - 120, H - 120, 48);
  context.fill();
  context.stroke();

  // Heading and date.
  context.fillStyle = accent;
  context.font = font(700, 28);
  context.fillText(text.heading.toUpperCase(), left, 150);
  context.fillStyle = muted;
  context.font = font(500, 28);
  context.textAlign = 'right';
  context.fillText(text.date, right, 150);
  context.textAlign = 'left';

  // The die: its colour, name and faces.
  context.fillStyle = colour ?? accent;
  context.strokeStyle = border;
  context.lineWidth = 3;
  context.beginPath();
  context.arc(left + 30, 238, 30, 0, 2 * Math.PI);
  context.fill();
  context.stroke();
  context.fillStyle = foreground;
  context.font = font(700, 64);
  context.fillText(text.name.slice(0, 24), left + 80, 260);
  context.fillStyle = muted;
  context.font = font(400, 28);
  context.fillText(text.faces.slice(0, 60), left + 80, 306);

  // The verdict, set off as a band.
  const flagged =
    report.verdict === 'biased' || report.verdict === 'slightlyBiased';
  const tone =
    report.verdict === 'looksFair' ? accent : flagged ? often : muted;
  context.fillStyle = mutedFill;
  context.beginPath();
  context.roundRect(left, 350, right - left, 250, 28);
  context.fill();
  context.fillStyle = tone;
  context.beginPath();
  context.roundRect(left, 350, 14, 250, [28, 0, 0, 28]);
  context.fill();
  context.fillStyle = foreground;
  context.font = font(700, 56);
  context.fillText(text.verdict, left + 50, 425);
  context.font = font(400, 30);
  context.fillStyle = muted;
  wrap(context, text.sentence, right - left - 90)
    .slice(0, 4)
    .forEach((line, index) =>
      context.fillText(line, left + 50, 478 + index * 40),
    );

  // Four figures in a row.
  const columnWidth = (right - left) / text.stats.length;
  text.stats.forEach(([label, value], index) => {
    const x = left + index * columnWidth;
    context.fillStyle = muted;
    context.font = font(600, 22);
    context.fillText(label.toUpperCase(), x, 664);
    context.fillStyle = foreground;
    context.font = font(700, 44);
    context.fillText(value, x, 718);
  });

  // Every face: its share as a bar, the anytime interval as a whisker, fair as a dashed line, the tolerance as a band.
  const top = 820;
  const bottom = 1130;
  context.fillStyle = muted;
  context.font = font(500, 26);
  context.fillText(text.chart, left, top - 30);
  const p = 1 / report.faces;
  const yMax = Math.min(
    1,
    Math.max(
      p * (1 + report.tolerance) * 1.2,
      ...report.faceReports.map((f) => f.share * 1.25),
    ),
  );
  const y = (share: number) =>
    bottom - (Math.min(share, yMax) / yMax) * (bottom - top);
  context.fillStyle = cssColour('--chart-band-2', 'rgba(79,70,229,0.07)');
  context.fillRect(
    left,
    y(p * (1 + report.tolerance)),
    right - left,
    y(p * (1 - report.tolerance)) - y(p * (1 + report.tolerance)),
  );
  const slot = (right - left) / report.faces;
  const barWidth = Math.max(6, slot * 0.56);
  report.faceReports.forEach((face, index) => {
    const centre = left + slot * (index + 0.5);
    context.fillStyle = face.flag
      ? face.flag === 'often'
        ? often
        : rarely
      : bar;
    context.beginPath();
    context.roundRect(
      centre - barWidth / 2,
      y(face.share),
      barWidth,
      Math.max(2, bottom - y(face.share)),
      [8, 8, 0, 0],
    );
    context.fill();
    if (report.rolls > 0) {
      context.strokeStyle = foreground;
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(centre, y(face.lower));
      context.lineTo(centre, y(face.upper));
      context.moveTo(centre - 10, y(face.lower));
      context.lineTo(centre + 10, y(face.lower));
      if (face.upper <= yMax) {
        context.moveTo(centre - 10, y(face.upper));
        context.lineTo(centre + 10, y(face.upper));
      }
      context.stroke();
    }
    context.fillStyle = foreground;
    context.font = font(600, report.faces > 12 ? 20 : 26);
    context.textAlign = 'center';
    context.fillText(text.faceLabels[index].slice(0, 4), centre, bottom + 40);
    context.textAlign = 'left';
  });
  context.strokeStyle = foreground;
  context.lineWidth = 2;
  context.setLineDash([10, 8]);
  context.beginPath();
  context.moveTo(left, y(p));
  context.lineTo(right, y(p));
  context.stroke();
  context.setLineDash([]);
  context.strokeStyle = border;
  context.beginPath();
  context.moveTo(left, bottom);
  context.lineTo(right, bottom);
  context.stroke();

  context.fillStyle = muted;
  context.font = font(400, 24);
  wrap(context, text.footer, right - left)
    .slice(0, 2)
    .forEach((line, index) => context.fillText(line, left, 1230 + index * 34));
}
