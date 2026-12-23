/**
 * The hangboard: hold numbers and sizes from the maker's own diagram, "Contact edge depths" at
 * https://www.metoliusclimbing.com/products/contact-training-board. Its written "Ten Minute Sequence"
 * uses other numbers. To support another board, add one here.
 */
export interface Hold {
  no: number;
  name: string;
  kind: 'pinch' | 'jug' | 'sloper' | 'pocket' | 'edge';
  /** Depth of edges and pockets. Blank for the rest, where a depth says little. */
  edge_mm: number | null;
  /** How many fingers fit. */
  fingers: 2 | 3 | 4;
}

const hold = (no: number, name: string, kind: Hold['kind'], edge_mm: number | null = null, fingers: Hold['fingers'] = 4): Hold => ({ no, name, kind, edge_mm, fingers });
const pocket = (no: number, mm: number, fingers: Hold['fingers']) => hold(no, `${mm} mm ${fingers}-finger pockets`, 'pocket', mm, fingers);
const edge = (no: number, mm: number) => hold(no, `${mm} mm edge`, 'edge', mm);

export const BOARD: { name: string; holds: readonly Hold[] } = {
  name: 'Metolius Contact Training Board',
  holds: [
    hold(1, 'Variable pinches', 'pinch'),
    hold(2, 'Outer jugs', 'jug'),
    hold(3, '63 mm round slopers', 'sloper'),
    pocket(4, 30, 4),
    pocket(5, 40, 2),
    pocket(6, 20, 3),
    pocket(7, 30, 3),
    pocket(8, 32, 2),
    pocket(9, 20, 4),
    pocket(10, 25, 3),
    pocket(11, 25, 2),
    pocket(12, 12, 4),
    pocket(13, 17, 3),
    pocket(14, 17, 2),
    hold(15, '53 mm flat sloper', 'sloper'),
    edge(16, 15),
    edge(17, 35),
    edge(18, 28),
    edge(19, 23),
  ],
};

export const holdNo = (no: number | null): Hold | undefined => BOARD.holds.find((h) => h.no === no);
