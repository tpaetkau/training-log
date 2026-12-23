/** The hangboard as a simple picture, with the holds in use lit up. Our own drawing, not the maker's. */
import { BOARD, holdNo } from '../../../shared/board';

type Box = [x: number, y: number, w: number, h: number];

/** Left half and center on a 400 x 170 board. Side holds are mirrored to the right. */
const SIDE: Record<number, Box> = {
  1: [4, 34, 24, 132],
  2: [4, 4, 62, 26],
  3: [70, 4, 62, 26],
  4: [34, 38, 56, 26],
  5: [94, 38, 38, 26],
  6: [34, 70, 36, 26],
  7: [74, 70, 32, 26],
  8: [110, 70, 22, 26],
  9: [34, 102, 40, 26],
  10: [78, 102, 30, 26],
  11: [112, 102, 20, 26],
  12: [34, 134, 40, 26],
  13: [78, 134, 30, 26],
  14: [112, 134, 20, 26],
};
const CENTER: Record<number, Box> = {
  15: [136, 4, 128, 26],
  16: [140, 38, 120, 26],
  17: [140, 70, 120, 26],
  18: [140, 102, 120, 26],
  19: [140, 134, 120, 26],
};

export function BoardPicture({ holds }: { holds: Array<number | null> }) {
  const lit = new Set(holds);
  const draw = (no: number, [x, y, w, h]: Box) => (
    <g class={lit.has(no) ? 'lit' : ''}>
      <rect x={x} y={y} width={w} height={h} rx={no === 2 || no === 3 || no === 15 ? 12 : 6} />
      <text x={x + w / 2} y={y + h / 2 + 5}>{no}</text>
    </g>
  );
  const names = [...lit].filter((n): n is number => n !== null).map((n) => `${n}, ${holdNo(n)?.name ?? ''}`);
  return (
    <svg class="board" viewBox="0 0 400 170" role="img" aria-label={names.length ? `Hold ${names.join('; ')} on the ${BOARD.name}` : BOARD.name}>
      {Object.entries(SIDE).map(([no, box]) => [draw(Number(no), box), draw(Number(no), [400 - box[0] - box[2], box[1], box[2], box[3]])])}
      {Object.entries(CENTER).map(([no, box]) => draw(Number(no), box))}
    </svg>
  );
}
