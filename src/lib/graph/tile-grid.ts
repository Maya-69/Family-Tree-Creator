import type { PersonNode, UnionNode } from "./types";

/** Fixed game-style tile dimensions with guaranteed corridor gutters around cards. */
export const TILE_WIDTH = 260;
export const TILE_HEIGHT = 224;
export const CARD_WIDTH = 196;
export const CARD_HEIGHT = 88;
export const CARD_OFFSET_X = (TILE_WIDTH - CARD_WIDTH) / 2; // 32px left/right padding (64px gap)
export const CARD_OFFSET_Y = 52; // 52px top padding, 84px bottom padding (= 136px gutter between rows)
export const UNION_HUB_SIZE = 18;

export interface TileCoord {
  col: number;
  row: number;
}

export interface TileBlock {
  id: string;
  gen: number;
  personIds: string[]; // ordered left-to-right; partners occupy contiguous integer columns
  unions: UnionNode[];
  colWidth: number;
}

export interface TileGridOptions {
  /** Hook for Stage 6 bilateral side priority (-1 left/paternal, 0 core, +1 right/maternal). */
  sidePriority?: Map<string, number>;
  /** Custom partner ordering comparator within a couple/remarriage block. */
  comparePartners?: (aId: string, bId: string) => number;
  /** Optional custom tile/world node overrides (hook for Stage 7). */
  personCoordOverrides?: Map<string, { x: number; y: number }>;
}

/** Converts integer tile `(col, row)` into top-left pixel coordinates of a Person card. */
export function tileToPersonPos(col: number, row: number): { x: number; y: number } {
  return {
    x: col * TILE_WIDTH + CARD_OFFSET_X,
    y: row * TILE_HEIGHT + CARD_OFFSET_Y,
  };
}

/**
 * 2D Occupancy Grid maintaining exclusive tile ownership `(col, row) -> personId`.
 * Guarantees no two person cards can ever overlap and provides elastic shifting.
 */
export class TileOccupancyGrid {
  private cells = new Map<string, string>();
  private personToCell = new Map<string, TileCoord>();

  private static key(col: number, row: number): string {
    return `${col},${row}`;
  }

  get(col: number, row: number): string | undefined {
    return this.cells.get(TileOccupancyGrid.key(col, row));
  }

  has(col: number, row: number): boolean {
    return this.cells.has(TileOccupancyGrid.key(col, row));
  }

  getCoord(personId: string): TileCoord | undefined {
    return this.personToCell.get(personId);
  }

  allEntries(): Array<{ personId: string; col: number; row: number }> {
    const list: Array<{ personId: string; col: number; row: number }> = [];
    for (const [personId, coord] of this.personToCell.entries()) {
      list.push({ personId, col: coord.col, row: coord.row });
    }
    return list;
  }

  set(personId: string, col: number, row: number): void {
    const prev = this.personToCell.get(personId);
    if (prev) {
      this.cells.delete(TileOccupancyGrid.key(prev.col, prev.row));
    }
    this.cells.set(TileOccupancyGrid.key(col, row), personId);
    this.personToCell.set(personId, { col, row });
  }

  /** Shifts a set of persons right/left by `deltaCols` tiles atomically. */
  shiftPersons(personIds: Iterable<string>, deltaCols: number): void {
    if (deltaCols === 0) return;
    const moves: Array<{ id: string; col: number; row: number }> = [];
    for (const id of personIds) {
      const c = this.personToCell.get(id);
      if (c) {
        moves.push({ id, col: c.col + deltaCols, row: c.row });
        this.cells.delete(TileOccupancyGrid.key(c.col, c.row));
      }
    }
    for (const m of moves) {
      this.cells.set(TileOccupancyGrid.key(m.col, m.row), m.id);
      this.personToCell.set(m.id, { col: m.col, row: m.row });
    }
  }

  /** Checks whether contiguous range `[startCol, startCol + width - 1]` on `row` is completely free. */
  isSpanFree(startCol: number, row: number, width: number): boolean {
    for (let c = startCol; c < startCol + width; c++) {
      if (this.has(c, row)) return false;
    }
    return true;
  }

  /** Shifts everything at `>= fromCol` right by `+delta` on all rows (elastic grid expansion). */
  expandGridRightFrom(fromCol: number, delta: number): void {
    if (delta <= 0) return;
    const toMove: string[] = [];
    for (const [personId, coord] of this.personToCell.entries()) {
      if (coord.col >= fromCol) toMove.push(personId);
    }
    this.shiftPersons(toMove, delta);
  }
}

export interface TileGridResult {
  grid: TileOccupancyGrid;
  blocks: Map<string, TileBlock>;
  personToBlockId: Map<string, string>;
  blockStartCol: Map<string, number>;
}

/**
 * Computes elastic, collision-free integer tile coordinates `(col, row)` for every
 * person in the graph. Expanding siblings horizontally or ancestors/children vertically
 * shifts neighboring subtrees outward by whole tiles so cards never collide.
 */
export function assignTileGrid(
  persons: PersonNode[],
  unions: UnionNode[],
  generations: Map<string, number>,
  options: TileGridOptions = {}
): TileGridResult {
  const personById = new Map(persons.map((p) => [p.id, p]));
  const hasParents = new Set<string>();
  for (const u of unions) {
    if (u.partnerIds.length > 0) {
      for (const cId of u.childIds) hasParents.add(cId);
    }
  }

  // Group spouses/partners connected via unions into contiguous horizontal TileBlocks
  const partnerAdj = new Map<string, Set<string>>();
  for (const p of persons) partnerAdj.set(p.id, new Set());
  for (const u of unions) {
    if (u.partnerIds.length >= 2) {
      for (let i = 0; i < u.partnerIds.length; i++) {
        for (let j = i + 1; j < u.partnerIds.length; j++) {
          partnerAdj.get(u.partnerIds[i])?.add(u.partnerIds[j]);
          partnerAdj.get(u.partnerIds[j])?.add(u.partnerIds[i]);
        }
      }
    }
  }

  const blocks = new Map<string, TileBlock>();
  const personToBlockId = new Map<string, string>();
  const visited = new Set<string>();

  for (const p of persons) {
    if (visited.has(p.id)) continue;
    const component: string[] = [];
    const queue = [p.id];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      if (visited.has(curr)) continue;
      visited.add(curr);
      component.push(curr);
      for (const peer of partnerAdj.get(curr) ?? []) {
        if (!visited.has(peer)) queue.push(peer);
      }
    }

    if (component.length >= 3) {
      const hub = component.reduce((best, id) =>
        (partnerAdj.get(id)?.size ?? 0) > (partnerAdj.get(best)?.size ?? 0)
          ? id
          : best
      );
      const others = component.filter((id) => id !== hub).sort((a, b) => {
        if (options.comparePartners) {
          const custom = options.comparePartners(a, b);
          if (custom !== 0) return custom;
        }
        const ya = personById.get(a)?.birthYear ?? 9999;
        const yb = personById.get(b)?.birthYear ?? 9999;
        return ya !== yb
          ? ya - yb
          : (personById.get(a)?.displayName ?? "").localeCompare(
              personById.get(b)?.displayName ?? ""
            );
      });
      const leftHalf = others.slice(0, Math.ceil(others.length / 2));
      const rightHalf = others.slice(Math.ceil(others.length / 2));
      component.splice(0, component.length, ...leftHalf, hub, ...rightHalf);
    } else {
      component.sort((a, b) => {
        if (options.comparePartners) {
          const custom = options.comparePartners(a, b);
          if (custom !== 0) return custom;
        }
        const aBlood = hasParents.has(a) ? 0 : 1;
        const bBlood = hasParents.has(b) ? 0 : 1;
        if (aBlood !== bBlood) return aBlood - bBlood;
        const ya = personById.get(a)?.birthYear ?? 9999;
        const yb = personById.get(b)?.birthYear ?? 9999;
        if (ya !== yb) return ya - yb;
        return (personById.get(a)?.displayName ?? "").localeCompare(
          personById.get(b)?.displayName ?? ""
        );
      });
    }

    const blockId = `blk_${component[0]}`;
    const gen = generations.get(component[0]) ?? 0;
    const blockUnions = unions.filter((u) =>
      u.partnerIds.some((pid) => component.includes(pid))
    );

    for (const pid of component) personToBlockId.set(pid, blockId);
    blocks.set(blockId, {
      id: blockId,
      gen,
      personIds: component,
      unions: blockUnions,
      colWidth: component.length,
    });
  }

  // Build parentBlock -> childBlocks DAG edges
  const childBlocksOfBlock = new Map<string, string[]>();
  const parentBlocksOfBlock = new Map<string, string[]>();
  for (const bId of blocks.keys()) {
    childBlocksOfBlock.set(bId, []);
    parentBlocksOfBlock.set(bId, []);
  }

  for (const u of unions) {
    const pBlockId = u.partnerIds[0] ? personToBlockId.get(u.partnerIds[0]) : undefined;
    if (!pBlockId) continue;
    for (const cId of u.childIds) {
      const cBlockId = personToBlockId.get(cId);
      if (!cBlockId || cBlockId === pBlockId) continue;
      const cList: string[] = childBlocksOfBlock.get(pBlockId) ?? [];
      if (!cList.includes(cBlockId)) cList.push(cBlockId);
      const pList: string[] = parentBlocksOfBlock.get(cBlockId) ?? [];
      if (!pList.includes(pBlockId)) pList.push(pBlockId);
    }
  }

  // Sort child blocks cleanly (sidePriority hook for Stage 6, then birthYear / name)
  const blockSideScore = (blockId: string): number => {
    if (!options.sidePriority) return 0;
    const blk = blocks.get(blockId);
    if (!blk) return 0;
    let sum = 0;
    let count = 0;
    for (const pid of blk.personIds) {
      const s = options.sidePriority.get(pid);
      if (s !== undefined) {
        sum += s;
        count++;
      }
    }
    return count > 0 ? sum / count : 0;
  };

  for (const children of childBlocksOfBlock.values()) {
    children.sort((a, b) => {
      const sa = blockSideScore(a);
      const sb = blockSideScore(b);
      if (sa !== sb) return sa - sb;
      const pa = personById.get(blocks.get(a)!.personIds[0]);
      const pb = personById.get(blocks.get(b)!.personIds[0]);
      const ya = pa?.birthYear ?? 9999;
      const yb = pb?.birthYear ?? 9999;
      if (ya !== yb) return ya - yb;
      return (pa?.displayName ?? "").localeCompare(pb?.displayName ?? "");
    });
  }

  // Compute tile subtree footprints recursively (in whole integer columns)
  const subtreeCols = new Map<string, number>();
  const computing = new Set<string>();

  function getSubtreeCols(blockId: string): number {
    if (subtreeCols.has(blockId)) return subtreeCols.get(blockId)!;
    const blk = blocks.get(blockId)!;
    if (computing.has(blockId)) return blk.colWidth;
    computing.add(blockId);

    const children = childBlocksOfBlock.get(blockId) ?? [];
    if (children.length === 0) {
      subtreeCols.set(blockId, blk.colWidth);
      computing.delete(blockId);
      return blk.colWidth;
    }

    // Reserve at least blk.colWidth columns; children pack left-to-right (0 extra gap tiles because TILE_WIDTH already has 52px padding!)
    const totalChildCols = children.reduce((sum, cId) => sum + getSubtreeCols(cId), 0);
    const result = Math.max(blk.colWidth, totalChildCols);
    subtreeCols.set(blockId, result);
    computing.delete(blockId);
    return result;
  }

  for (const bId of blocks.keys()) {
    getSubtreeCols(bId);
  }

  // Top-down integer-tile placement with elastic contour collision avoidance
  const blockStartCol = new Map<string, number>();
  const placedBlocks = new Set<string>();
  const grid = new TileOccupancyGrid();

  const rootBlocks = Array.from(blocks.values())
    .filter((b) => (parentBlocksOfBlock.get(b.id)?.length ?? 0) === 0)
    .sort((a, b) => {
      const sa = blockSideScore(a.id);
      const sb = blockSideScore(b.id);
      if (sa !== sb) return sa - sb;
      return a.gen - b.gen || a.id.localeCompare(b.id);
    });

  // Places a block's persons onto `grid`, shifting rightward if another branch already claimed those tiles
  function commitBlockToGrid(blk: TileBlock, desiredStartCol: number): number {
    let col = Math.round(desiredStartCol);
    while (!grid.isSpanFree(col, blk.gen, blk.colWidth)) {
      col++;
    }
    blockStartCol.set(blk.id, col);
    blk.personIds.forEach((pid, idx) => {
      grid.set(pid, col + idx, blk.gen);
    });
    return col;
  }

  function placeSubtree(blockId: string, leftCol: number): void {
    if (placedBlocks.has(blockId)) return;
    placedBlocks.add(blockId);

    const blk = blocks.get(blockId)!;
    const unplacedChildren = (childBlocksOfBlock.get(blockId) ?? []).filter(
      (cId) => !placedBlocks.has(cId)
    );

    if (unplacedChildren.length === 0) {
      commitBlockToGrid(blk, leftCol);
      return;
    }

    // Use unplaced children's actual column span so already-placed shared children don't inflate empty gaps
    const childTotalCols = unplacedChildren.reduce(
      (sum, cId) => sum + (subtreeCols.get(cId) ?? 1),
      0
    );
    const localSpan = Math.max(blk.colWidth, childTotalCols);
    let cursorCol = leftCol + Math.max(0, Math.floor((localSpan - childTotalCols) / 2));
    const childCenters: number[] = [];

    for (const cId of unplacedChildren) {
      const cCols = subtreeCols.get(cId) ?? blocks.get(cId)!.colWidth;
      placeSubtree(cId, cursorCol);
      const placedCol = blockStartCol.get(cId) ?? cursorCol;
      const cBlk = blocks.get(cId)!;
      childCenters.push(placedCol + cBlk.colWidth / 2);
      cursorCol = Math.max(cursorCol + cCols, placedCol + cBlk.colWidth);
    }

    const minCenter = Math.min(...childCenters);
    const maxCenter = Math.max(...childCenters);
    const center = (minCenter + maxCenter) / 2;
    const desiredStart = Math.round(center - blk.colWidth / 2);
    commitBlockToGrid(blk, desiredStart);
  }

  let rootCursor = 0;
  const updateRootCursor = () => {
    let maxCol = -1;
    for (const e of grid.allEntries()) {
      maxCol = Math.max(maxCol, e.col);
    }
    rootCursor = maxCol + 1;
  };

  for (const rb of rootBlocks) {
    if (placedBlocks.has(rb.id)) continue;
    placeSubtree(rb.id, rootCursor);
    updateRootCursor();
  }

  // Place any leftover blocks (e.g., unknown-parent sibling clusters)
  for (const blk of blocks.values()) {
    if (!placedBlocks.has(blk.id)) {
      placeSubtree(blk.id, rootCursor);
      updateRootCursor();
    }
  }

  // Secondary centering pass: keep orphan/multi-parent root blocks & single leaf children close to their family
  for (const rb of rootBlocks) {
    const cIds = childBlocksOfBlock.get(rb.id) ?? [];
    if (cIds.length === 0) continue;
    const cCols = cIds
      .map((cid) => {
        const s = blockStartCol.get(cid);
        const b = blocks.get(cid);
        return s !== undefined && b ? s + b.colWidth / 2 : null;
      })
      .filter((v): v is number => v !== null);
    if (cCols.length === 0) continue;
    const avgChildCenter =
      cCols.reduce((a, b) => a + b, 0) / cCols.length;
    const curStart = blockStartCol.get(rb.id);
    if (curStart === undefined) continue;
    const idealStart = Math.round(avgChildCenter - rb.colWidth / 2);
    if (Math.abs(idealStart - curStart) > 1) {
      const dir = idealStart > curStart ? -1 : 1;
      for (let step = 0; step <= 6; step++) {
        const tryCol = idealStart + step * dir;
        let free = true;
        for (let c = tryCol; c < tryCol + rb.colWidth; c++) {
          const occupant = grid.get(c, rb.gen);
          if (occupant && !rb.personIds.includes(occupant)) {
            free = false;
            break;
          }
        }
        if (free) {
          blockStartCol.set(rb.id, tryCol);
          rb.personIds.forEach((pid, idx) => {
            grid.set(pid, tryCol + idx, rb.gen);
          });
          break;
        }
      }
    }
  }

  // Pull far-out leaf child blocks back toward their nearest parent center when closer free tiles exist
  for (const blk of blocks.values()) {
    if ((childBlocksOfBlock.get(blk.id)?.length ?? 0) > 0) continue;
    const pIds = parentBlocksOfBlock.get(blk.id) ?? [];
    if (pIds.length === 0) continue;
    const curStart = blockStartCol.get(blk.id);
    if (curStart === undefined) continue;
    const pCenters = pIds
      .map((pid) => {
        const s = blockStartCol.get(pid);
        const b = blocks.get(pid);
        return s !== undefined && b ? s + b.colWidth / 2 : null;
      })
      .filter((v): v is number => v !== null);
    if (pCenters.length === 0) continue;
    const avgParent = pCenters.reduce((a, b) => a + b, 0) / pCenters.length;
    const idealStart = Math.round(avgParent - blk.colWidth / 2);
    if (Math.abs(curStart - idealStart) <= 1) continue;

    // Search closest free column near idealStart that is strictly closer than curStart
    let bestCol = curStart;
    let bestDist = Math.abs(curStart - idealStart);
    const minSearch = Math.min(curStart, idealStart);
    const maxSearch = Math.max(curStart, idealStart);
    for (let tryCol = minSearch; tryCol <= maxSearch; tryCol++) {
      let free = true;
      for (let c = tryCol; c < tryCol + blk.colWidth; c++) {
        const occupant = grid.get(c, blk.gen);
        if (occupant && !blk.personIds.includes(occupant)) {
          free = false;
          break;
        }
      }
      if (free) {
        const d = Math.abs(tryCol - idealStart);
        if (d < bestDist) {
          bestDist = d;
          bestCol = tryCol;
        }
      }
    }
    if (bestCol !== curStart) {
      blockStartCol.set(blk.id, bestCol);
      blk.personIds.forEach((pid, idx) => {
        grid.set(pid, bestCol + idx, blk.gen);
      });
    }
  }

  // Normalize minCol to >= 0 cleanly
  let minCol = Infinity;
  for (const e of grid.allEntries()) {
    minCol = Math.min(minCol, e.col);
  }
  if (Number.isFinite(minCol) && minCol !== 0) {
    const shift = -minCol;
    grid.shiftPersons(
      grid.allEntries().map((e) => e.personId),
      shift
    );
    for (const [bId, col] of blockStartCol.entries()) {
      blockStartCol.set(bId, col + shift);
    }
  }

  return { grid, blocks, personToBlockId, blockStartCol };
}
