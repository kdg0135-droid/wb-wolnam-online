import { BoardCell, BoardCoord, BoardPreset, StoneColor } from '../types/game';
import { analyzeBoardMaxScore, STONE_SCORES } from '../engine/wbEngine';

// Helper to create empty grid
function createGrid(rows: number, cols: number): BoardCell[][] {
  const g: BoardCell[][] = [];
  for (let r = 0; r < rows; r++) {
    g.push(new Array(cols).fill(null));
  }
  return g;
}

/**
 * 19x19 Baduk Standard 9 Star Points (화점) Coordinates (0-indexed)
 */
export const HWAJEOM_POINTS: { id: string; name: string; r: number; c: number; defaultOrient: 'horizontal' | 'vertical' | 'none' }[] = [
  { id: 'hw_tl', name: '좌상 화점', r: 3, c: 3, defaultOrient: 'none' },
  { id: 'hw_tc', name: '상변 화점', r: 3, c: 9, defaultOrient: 'horizontal' },
  { id: 'hw_tr', name: '우상 화점', r: 3, c: 15, defaultOrient: 'none' },
  { id: 'hw_ml', name: '좌변 화점', r: 9, c: 3, defaultOrient: 'vertical' },
  { id: 'hw_mc', name: '천원 (중앙)', r: 9, c: 9, defaultOrient: 'horizontal' },
  { id: 'hw_mr', name: '우변 화점', r: 9, c: 15, defaultOrient: 'vertical' },
  { id: 'hw_bl', name: '좌하 화점', r: 15, c: 3, defaultOrient: 'none' },
  { id: 'hw_bc', name: '하변 화점', r: 15, c: 9, defaultOrient: 'horizontal' },
  { id: 'hw_br', name: '우하 화점', r: 15, c: 15, defaultOrient: 'none' },
];

/**
 * Creates pure 19x19 alternating checkerboard stones (교차 착수)
 * Corners (0,0), (0,18), (18,0), (18,18) are all Black stones, exactly as shown in PDF image.
 */
export function createBase19x19Board(): BoardCell[][] {
  const rows = 19;
  const cols = 19;
  const grid = createGrid(rows, cols);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      grid[r][c] = (r + c) % 2 === 0 ? 'black' : 'white';
    }
  }

  return grid;
}

/**
 * PDF 2p Tip: 흑백돌 혼합패턴 (Mixed Stone Pattern)
 * Applies or resets diamond cluster of radius 2 centered at (centerR, centerC)
 */
export function applyMixedPatternAtHwajeom(
  grid: BoardCell[][],
  centerR: number,
  centerC: number,
  orientation: 'horizontal' | 'vertical' | 'none'
): void {
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      if (Math.abs(dr) + Math.abs(dc) <= 2) {
        const r = centerR + dr;
        const c = centerC + dc;
        if (r >= 0 && r < grid.length && c >= 0 && c < grid[0].length) {
          if (orientation === 'none') {
            // Restore regular alternating checkerboard
            grid[r][c] = (r + c) % 2 === 0 ? 'black' : 'white';
          } else if (orientation === 'horizontal') {
            // Left half is black, right half is white
            grid[r][c] = dc <= 0 ? 'black' : 'white';
          } else if (orientation === 'vertical') {
            // Top half is white, bottom half is black
            grid[r][c] = dr <= 0 ? 'white' : 'black';
          }
        }
      }
    }
  }
}

/**
 * Constructs the official 19x19 Full Board matching PDF Page 1 image with the 5 Hwajeom patterns.
 */
export function makeOfficial19x19Board(
  activeHwajeomConfig: Record<string, 'horizontal' | 'vertical' | 'none'> = {}
): BoardPreset {
  const grid = createBase19x19Board();

  // If specific overrides provided, apply them; otherwise default is pure alternating checkerboard
  for (const hw of HWAJEOM_POINTS) {
    const orient = activeHwajeomConfig[hw.id];
    if (orient && orient !== 'none') {
      applyMixedPatternAtHwajeom(grid, hw.r, hw.c, orient);
    }
  }

  return {
    id: 'page1_official_19x19',
    name: '19×19 공식 기본 교차판',
    description: '흑돌과 백돌이 19×19 전면에 걸쳐 완벽하게 교차 배치된 공식 기본 교차판입니다. 천원 흑돌을 떼어내고 대국을 시작합니다.',
    rows: 19,
    cols: 19,
    targetColor: 'black',
    expectedMaxScore: 24,
    grid,
  };
}

/**
 * Page 10 & 11: 공식 알떼기 테스트 문제 (정답: 15점, 1개의 시작점 ①)
 */
function makePage11Preset(): BoardPreset {
  const rows = 10;
  const cols = 8;
  const grid = createGrid(rows, cols);

  // Row 0
  grid[0][1] = 'black';
  grid[0][2] = 'white';
  grid[0][3] = 'black';
  grid[0][4] = 'black';
  grid[0][5] = 'black';
  grid[0][6] = 'white';
  grid[0][7] = 'black';

  // Row 1
  grid[1][1] = 'white';
  grid[1][2] = 'black'; // 10
  grid[1][3] = 'black'; // 9
  grid[1][4] = 'black'; // 8
  grid[1][5] = 'white';
  grid[1][6] = 'black'; // 3
  grid[1][7] = 'black';

  // Row 2
  grid[2][1] = 'white';
  grid[2][2] = 'black'; // 11
  grid[2][3] = 'white';
  grid[2][5] = 'black'; // ① Starting point!
  grid[2][6] = 'black'; // 2

  // Row 3
  grid[3][1] = 'white';
  grid[3][4] = 'black'; // 7
  grid[3][5] = 'white';
  grid[3][6] = 'black'; // 4
  grid[3][7] = 'black';

  // Row 4
  grid[4][1] = 'black'; // 13
  grid[4][2] = 'black'; // 12
  grid[4][3] = 'white';
  grid[4][4] = 'black'; // 6
  grid[4][5] = 'white';
  grid[4][6] = 'black'; // 5
  grid[4][7] = 'black';

  // Row 5
  grid[5][1] = 'black'; // 14
  grid[5][2] = 'white';
  grid[5][3] = 'black';
  grid[5][4] = 'white';
  grid[5][5] = 'black';
  grid[5][6] = 'white';

  // Row 6
  grid[6][1] = 'black'; // 15
  grid[6][2] = 'white';
  grid[6][3] = 'white';
  grid[6][4] = 'black';
  grid[6][5] = 'white';
  grid[6][6] = 'black';

  return {
    id: 'page11_test_puzzle',
    name: '11p 공식 테스트 문제 (15점 검증)',
    description: 'PDF 10~11페이지 테스트 문제. 시작점 ①에서 출발하여 정확히 15점(흑돌 15개)을 달성하는 대표 검증 보드입니다.',
    rows,
    cols,
    targetColor: 'black',
    expectedMaxScore: 15,
    expectedStartingPoints: [{ r: 2, c: 5 }],
    grid,
  };
}

/**
 * Page 8: 백돌 총 20점 예제 (시작점 ①, ⑨, ⑩ 3개)
 */
function makePage8ePreset(): BoardPreset {
  const rows = 9;
  const cols = 7;
  const grid = createGrid(rows, cols);

  grid[1][1] = 'black';
  grid[1][2] = 'white';
  grid[1][5] = 'white';

  grid[2][1] = 'black';
  grid[2][2] = 'white';
  grid[2][3] = 'white';
  grid[2][4] = 'white';

  grid[3][1] = 'black';
  grid[3][3] = 'white'; // 10
  grid[3][4] = 'white'; // 8
  grid[3][5] = 'white'; // 9

  grid[4][1] = 'black';
  grid[4][3] = 'white';
  grid[4][4] = 'black';

  grid[5][1] = 'black';
  grid[5][2] = 'white';
  grid[5][4] = 'black';

  grid[6][1] = 'black';
  grid[6][2] = 'white';
  grid[6][3] = 'black';
  grid[6][5] = 'white'; // 1

  grid[7][2] = 'black';
  grid[7][3] = 'black';
  grid[7][4] = 'black';
  grid[7][5] = 'white'; // 2

  return {
    id: 'page8_example_e',
    name: '8p 예제 (e) 백돌 20점',
    description: 'PDF 8페이지 예제. 백돌 10개(20점) 연결 경로. 시작점 ①, ⑨, ⑩ 3곳에서만 최고점수 달성.',
    rows,
    cols,
    targetColor: 'white',
    expectedMaxScore: 20,
    expectedStartingPoints: [
      { r: 6, c: 5 },
      { r: 3, c: 5 },
      { r: 3, c: 3 },
    ],
    grid,
  };
}

/**
 * Page 9: 흑돌 총 11점 예제 (시작점 ①, ⑨ 2개)
 */
function makePage9fPreset(): BoardPreset {
  const rows = 9;
  const cols = 7;
  const grid = createGrid(rows, cols);

  grid[1][1] = 'black';
  grid[1][2] = 'white';
  grid[1][3] = 'black';
  grid[1][4] = 'black';
  grid[1][5] = 'black';
  grid[1][6] = 'black';

  grid[2][1] = 'white';
  grid[2][2] = 'black';
  grid[2][3] = 'black';
  grid[2][4] = 'white';
  grid[2][5] = 'black';
  grid[2][6] = 'black';

  grid[3][1] = 'white';
  grid[3][2] = 'white';
  grid[3][4] = 'black';
  grid[3][5] = 'white';

  grid[4][1] = 'white';
  grid[4][5] = 'black';

  grid[5][1] = 'black';
  grid[5][2] = 'black'; // 9
  grid[5][3] = 'black';
  grid[5][4] = 'white';
  grid[5][5] = 'black';
  grid[5][6] = 'black'; // 1

  grid[6][1] = 'white';
  grid[6][2] = 'black';
  grid[6][3] = 'white';
  grid[6][4] = 'black';
  grid[6][5] = 'black';
  grid[6][6] = 'white';

  grid[7][1] = 'white';
  grid[7][2] = 'black';
  grid[7][3] = 'white';
  grid[7][4] = 'black';
  grid[7][5] = 'white';
  grid[7][6] = 'black';

  return {
    id: 'page9_example_f',
    name: '9p 예제 (f) 흑돌 11점',
    description: 'PDF 9페이지 예제. 흑돌 11개(11점) 연결 경로. 시작점 ①, ⑨ 2곳에서만 최고점수 달성.',
    rows,
    cols,
    targetColor: 'black',
    expectedMaxScore: 11,
    expectedStartingPoints: [
      { r: 5, c: 6 },
      { r: 5, c: 2 },
    ],
    grid,
  };
}

/**
 * Page 7c: 백돌 총 16점 예제 (백돌 8개)
 */
function makePage7cPreset(): BoardPreset {
  const rows = 5;
  const cols = 7;
  const grid = createGrid(rows, cols);

  grid[1][1] = 'white';
  grid[1][2] = 'black';
  grid[1][3] = 'white';
  grid[1][4] = 'white';
  grid[1][5] = 'white';
  grid[1][6] = 'black';

  grid[2][1] = 'black';
  grid[2][2] = 'white';
  grid[2][3] = 'white';
  grid[2][5] = 'white';

  grid[3][1] = 'white';
  grid[3][2] = 'black';
  grid[3][3] = 'white';
  grid[3][4] = 'black';
  grid[3][5] = 'black';
  grid[3][6] = 'white';

  return {
    id: 'page7_example_c',
    name: '7p 예제 (c) 백돌 16점',
    description: 'PDF 7페이지 예제 (c). 백돌 8개 연결(8 x 2 = 16점).',
    rows,
    cols,
    targetColor: 'white',
    expectedMaxScore: 16,
    grid,
  };
}

/**
 * Page 7d: 흑돌 총 9점 예제 (흑돌 9개)
 */
function makePage7dPreset(): BoardPreset {
  const rows = 4;
  const cols = 7;
  const grid = createGrid(rows, cols);

  grid[1][1] = 'black';
  grid[1][2] = 'black';
  grid[1][3] = 'black';
  grid[1][4] = 'white';
  grid[1][5] = 'black';
  grid[1][6] = 'white';

  grid[2][1] = 'white';
  grid[2][2] = 'white';
  grid[2][3] = 'black';
  grid[2][5] = 'black';
  grid[2][6] = 'black';

  grid[3][1] = 'black';
  grid[3][2] = 'white';
  grid[3][3] = 'black';
  grid[3][4] = 'black';
  grid[3][5] = 'white';
  grid[3][6] = 'black';

  return {
    id: 'page7_example_d',
    name: '7p 예제 (d) 흑돌 9점',
    description: 'PDF 7페이지 예제 (d). 흑돌 9개 연결(9 x 1 = 9점).',
    rows,
    cols,
    targetColor: 'black',
    expectedMaxScore: 9,
    grid,
  };
}

export interface CarvedRandomBoard extends BoardPreset {
  difficulty: number;
  signature: string;
}

export const RANDOM_DIFFICULTY_CONFIG: {
  level: number;
  label: string;
  desc: string;
  targetStones: [number, number];
}[] = [
  { level: 1, label: '1단계 (입문)', desc: '기초 침투 3~4개 알떼기', targetStones: [3, 4] },
  { level: 2, label: '2단계 (초급)', desc: '완만한 침투 5~6개 알떼기', targetStones: [5, 6] },
  { level: 3, label: '3단계 (초중급)', desc: '방향 전환 7~8개 알떼기', targetStones: [7, 8] },
  { level: 4, label: '4단계 (중급)', desc: '갈림길 유혹 9~10개 알떼기', targetStones: [9, 10] },
  { level: 5, label: '5단계 (중고급)', desc: '복합 침투로 11~12개 알떼기', targetStones: [11, 12] },
  { level: 6, label: '6단계 (고급)', desc: '화점 심층 침투 13~14개 알떼기', targetStones: [13, 14] },
  { level: 7, label: '7단계 (숙련)', desc: '11p 공식 퍼즐급 15~16개 알떼기', targetStones: [15, 16] },
  { level: 8, label: '8단계 (달인)', desc: '광범위 침투로 17~19개 알떼기', targetStones: [17, 19] },
  { level: 9, label: '9단계 (초인)', desc: '미로형 연결망 20~23개 알떼기', targetStones: [20, 23] },
  { level: 10, label: '10단계 (신선)', desc: '그랜드 마스터 24~28개 알떼기', targetStones: [24, 28] },
];

/**
 * 사용자 핵심 규칙:
 * - 랜덤판의 흑돌 백돌 한꺼번에 몰리지 않은 순수 교차 배치(체커보드)를 엄격한 원칙으로 함.
 * - 중앙 천원(9, 9)에서 대국이 시작되어 얼마간 게임이 이뤄진 상태(빈 공간들이 중앙에서 바깥으로 개방된 형태)로 배치.
 * - 흑돌과 백돌이 서로 뭉치는 혼합패턴을 배제하고, 모든 남아있는 돌은 (r+c)%2 교차 규칙을 엄격히 유지.
 * - 클리어할 때마다 난이도 1~10단계로 정밀 상승하며, 중복 패턴을 회피하여 매번 신선한 연결 경로 제공.
 */
export function generateCarvedRandomBoard(
  difficulty = 1,
  targetColor: StoneColor = 'black',
  avoidSignatures: string[] = [],
  rows = 19,
  cols = 19
): CarvedRandomBoard {
  const diffIndex = Math.max(1, Math.min(10, difficulty)) - 1;
  const config = RANDOM_DIFFICULTY_CONFIG[diffIndex];
  const [minStones, maxStones] = config.targetStones;
  const targetStoneCount = Math.floor(minStones + Math.random() * (maxStones - minStones + 1));

  const centerR = Math.floor(rows / 2); // 9
  const centerC = Math.floor(cols / 2); // 9

  // 중앙 천원에서 뻗어나갈 수 있는 10개 대표 전개 패턴 (방위별 및 나선형)
  const expansionPatterns: {
    id: string;
    name: string;
    primaryDirs: [number, number][];
  }[] = [
    { id: 'north_flow', name: '천원 상변 전개형', primaryDirs: [[-1, 0], [0, 1], [0, -1], [1, 0]] },
    { id: 'south_flow', name: '천원 하변 전개형', primaryDirs: [[1, 0], [0, 1], [0, -1], [-1, 0]] },
    { id: 'east_flow', name: '천원 우변 전개형', primaryDirs: [[0, 1], [1, 0], [-1, 0], [0, -1]] },
    { id: 'west_flow', name: '천원 좌변 전개형', primaryDirs: [[0, -1], [1, 0], [-1, 0], [0, 1]] },
    { id: 'ne_corridor', name: '천원 우상향 전개형', primaryDirs: [[-1, 0], [0, 1], [1, 0], [0, -1]] },
    { id: 'nw_corridor', name: '천원 좌상향 전개형', primaryDirs: [[-1, 0], [0, -1], [1, 0], [0, 1]] },
    { id: 'se_corridor', name: '천원 우하향 전개형', primaryDirs: [[1, 0], [0, 1], [-1, 0], [0, -1]] },
    { id: 'sw_corridor', name: '천원 좌하향 전개형', primaryDirs: [[1, 0], [0, -1], [-1, 0], [0, 1]] },
    { id: 'zigzag_horiz', name: '천원 지그재그 횡단형', primaryDirs: [[0, 1], [-1, 0], [0, -1], [1, 0]] },
    { id: 'zigzag_vert', name: '천원 지그재그 종단형', primaryDirs: [[1, 0], [0, 1], [-1, 0], [0, -1]] },
  ];

  let bestCandidate: CarvedRandomBoard | null = null;
  let bestScoreDiff = 999;

  const shuffledPatterns = [...expansionPatterns].sort(() => Math.random() - 0.5);

  for (let attempt = 0; attempt < 35; attempt++) {
    const pattern = shuffledPatterns[attempt % shuffledPatterns.length];

    // 1. 순수 교차판(19×19 체커보드) - 흑돌과 백돌이 절대 한 곳에 뭉치지 않음!
    // (r + c) % 2 === 0 ? 'black' : 'white'
    const grid = createBase19x19Board();

    // 2. 중앙 천원(9, 9) 흑돌 제거 (대국의 시발점)
    grid[centerR][centerC] = null;

    // 3. 중앙 천원에서 대국이 얼마간 진행된 상태 조성
    // 첫 착수 돌 (targetColor) 결정 및 천원 통로 개방
    let startR = centerR;
    let startC = centerC;

    // 4개 주 방위 중 패턴에 맞는 첫 전개 방향 선택
    const initDirs: [number, number][] = (
      [[-1, 0], [1, 0], [0, -1], [0, 1]] as [number, number][]
    ).sort(() => Math.random() - 0.5);

    const firstDir: [number, number] = pattern.primaryDirs[0];
    const sortedInitDirs: [number, number][] = [
      firstDir,
      ...initDirs.filter(([dr, dc]) => dr !== firstDir[0] || dc !== firstDir[1]),
    ];
    const chosenDir: [number, number] = sortedInitDirs[attempt % sortedInitDirs.length];

    if (targetColor === 'white') {
      // 천원(9,9 흑) 바로 인접 4방향은 모두 백돌임 -> 천원이 비었으므로 인접 백돌이 즉시 시작점 인정!
      startR = centerR + chosenDir[0];
      startC = centerC + chosenDir[1];
    } else {
      // 흑돌을 목표로 할 경우: 천원(9,9)에서 백돌 1개를 이미 뗀 통로(adjR, adjC = null)를 거쳐
      // 2칸 거리의 흑돌이 시작점이 됨
      const bridgeR = centerR + chosenDir[0];
      const bridgeC = centerC + chosenDir[1];
      grid[bridgeR][bridgeC] = null; // 중간 상대(백)돌 제거된 상태

      startR = centerR + chosenDir[0] * 2;
      startC = centerC + chosenDir[1] * 2;
    }

    // 자연스러운 대국 진행감 연출: 중앙 천원 주변에 이전 턴에서 뗀 돌 1~2개 추가 개방
    const ambientDirs = ([[-1, 0], [1, 0], [0, -1], [0, 1]] as [number, number][]).filter(
      ([dr, dc]) => dr !== chosenDir[0] || dc !== chosenDir[1]
    );
    if (ambientDirs.length > 0 && Math.random() < 0.6) {
      const amb = ambientDirs[Math.floor(Math.random() * ambientDirs.length)];
      const ar = centerR + amb[0];
      const ac = centerC + amb[1];
      if (ar >= 1 && ar < rows - 1 && ac >= 1 && ac < cols - 1) {
        grid[ar][ac] = null;
      }
    }

    // 4. 중앙 천원 시작점으로부터 목표 돌 개수(targetStoneCount)만큼 연결 경로 파고들기
    const path: BoardCoord[] = [{ r: startR, c: startC }];
    const visited = new Set<string>([`${startR},${startC}`]);
    let curr = { r: startR, c: startC };
    let failStreak = 0;
    let prevDir: [number, number] | null = [chosenDir[0], chosenDir[1]];

    while (path.length < targetStoneCount && failStreak < 16) {
      const candidateDirs: [number, number][] = [];
      if (prevDir && Math.random() < (difficulty <= 3 ? 0.65 : 0.45)) {
        candidateDirs.push(prevDir);
      }
      for (const d of pattern.primaryDirs) {
        if (!candidateDirs.some(([dr, dc]) => dr === d[0] && dc === d[1])) {
          candidateDirs.push(d);
        }
      }
      const shuffledRem = (
        [[-1, 0], [1, 0], [0, -1], [0, 1]] as [number, number][]
      ).sort(() => Math.random() - 0.5);
      for (const d of shuffledRem) {
        if (!candidateDirs.some(([dr, dc]) => dr === d[0] && dc === d[1])) {
          candidateDirs.push(d);
        }
      }

      let stepped = false;

      for (const [dr, dc] of candidateDirs) {
        // 교차판에서 같은 색 돌은 직교 2칸 거리에 위치
        const nextR = curr.r + dr * 2;
        const nextC = curr.c + dc * 2;

        if (nextR < 1 || nextR >= rows - 1 || nextC < 1 || nextC >= cols - 1) continue;
        if (visited.has(`${nextR},${nextC}`)) continue;
        if (grid[nextR][nextC] !== targetColor) continue;

        // 중간 상대돌 제거 (시야선 확보 및 통로 개방)
        const midR = curr.r + dr;
        const midC = curr.c + dc;
        grid[midR][midC] = null;

        visited.add(`${nextR},${nextC}`);
        path.push({ r: nextR, c: nextC });
        curr = { r: nextR, c: nextC };
        prevDir = [dr, dc];
        stepped = true;
        break;
      }

      if (!stepped) {
        failStreak++;
        prevDir = null;
      }
    }

    if (path.length < Math.max(2, minStones - 1)) continue;

    // 5. 중급 이상(난이도 3 이상)에서 갈림길 트랩(막다른 길) 1~2개 추가 (대국 완성도 증대)
    if (difficulty >= 3 && path.length >= 4) {
      const branchOrigin = path[Math.floor(path.length / 2)];
      const decoyDirs = [[0, 1], [0, -1], [1, 0], [-1, 0]].sort(() => Math.random() - 0.5);
      for (const [ddr, ddc] of decoyDirs) {
        const dR = branchOrigin.r + ddr * 2;
        const dC = branchOrigin.c + ddc * 2;
        if (
          dR >= 1 &&
          dR < rows - 1 &&
          dC >= 1 &&
          dC < cols - 1 &&
          !visited.has(`${dR},${dC}`) &&
          grid[dR][dC] === targetColor
        ) {
          grid[branchOrigin.r + ddr][branchOrigin.c + ddc] = null; // 중간 뚫기
          visited.add(`${dR},${dC}`);
          break;
        }
      }
    }

    // 6. 엔진으로 실제 최고점수와 시작점 정밀 검증
    const analysis = analyzeBoardMaxScore(grid, targetColor, 120);
    if (analysis.maxStoneCount < 2 || analysis.startingPoints.length === 0) continue;

    const signature = `tianyuan_${pattern.id}_len_${analysis.maxStoneCount}_st_${analysis.startingPoints[0].r}_${analysis.startingPoints[0].c}`;
    const isRepeated = avoidSignatures.includes(signature);
    const scoreVal = analysis.maxStoneCount * STONE_SCORES[targetColor];
    const diff = Math.abs(analysis.maxStoneCount - targetStoneCount);

    const candidate: CarvedRandomBoard = {
      id: `random_l${difficulty}_${Date.now()}_${attempt}`,
      name: `🎲 랜덤 ${difficulty}단계: ${config.label} (${scoreVal}점)`,
      description: `중앙 천원에서 대국이 진행된 상태의 ${pattern.name} ${difficulty}단계 랜덤 대전판입니다. 순수 교차 배치 원칙을 유지하며 최고 ${analysis.maxStoneCount}개(${scoreVal}점) 알떼기가 가능합니다.`,
      rows,
      cols,
      targetColor,
      expectedMaxScore: scoreVal,
      expectedStartingPoints: analysis.startingPoints,
      grid,
      difficulty,
      signature,
    };

    if (!isRepeated && analysis.maxStoneCount >= minStones && analysis.maxStoneCount <= maxStones + 1) {
      return candidate;
    }

    if (diff < bestScoreDiff && (!isRepeated || attempt > 20)) {
      bestScoreDiff = diff;
      bestCandidate = candidate;
    }
  }

  if (bestCandidate) return bestCandidate;

  return makeFallbackCarvedBoard(difficulty, targetColor);
}

/**
 * 중앙 천원 기반 확정적 폴백 보드
 */
function makeFallbackCarvedBoard(difficulty = 1, targetColor: StoneColor = 'black'): CarvedRandomBoard {
  const diffIndex = Math.max(1, Math.min(10, difficulty)) - 1;
  const config = RANDOM_DIFFICULTY_CONFIG[diffIndex];
  const targetStones = config.targetStones[0];
  const grid = createBase19x19Board();

  const centerR = 9;
  const centerC = 9;
  grid[centerR][centerC] = null; // 천원 개방

  let currR = centerR;
  let currC = centerC;

  if (targetColor === 'white') {
    currR = centerR - 1;
    currC = centerC;
  } else {
    grid[centerR - 1][centerC] = null;
    currR = centerR - 2;
    currC = centerC;
  }

  let count = 1;
  const visited = new Set<string>([`${currR},${currC}`]);

  const dirs = [[0, 1], [1, 0], [0, -1], [-1, 0]];
  let dirIdx = 0;

  while (count < targetStones) {
    const [dr, dc] = dirs[dirIdx % dirs.length];
    const nR = currR + dr * 2;
    const nC = currC + dc * 2;

    if (nR >= 1 && nR < 18 && nC >= 1 && nC < 18 && !visited.has(`${nR},${nC}`)) {
      grid[currR + dr][currC + dc] = null;
      currR = nR;
      currC = nC;
      visited.add(`${currR},${currC}`);
      count++;
      if (count % 2 === 0) dirIdx++;
    } else {
      dirIdx++;
      if (dirIdx > 8) break;
    }
  }

  const analysis = analyzeBoardMaxScore(grid, targetColor, 120);
  const scoreVal = analysis.maxStoneCount * STONE_SCORES[targetColor];
  const signature = `tianyuan_fallback_l${difficulty}_${analysis.maxStoneCount}`;

  return {
    id: `random_l${difficulty}_fallback_${Date.now()}`,
    name: `🎲 랜덤 ${difficulty}단계: ${config.label} (${scoreVal}점)`,
    description: `중앙 천원에서 진행된 순수 교차 배치 ${difficulty}단계 대전판입니다. (최고 가능 점수: ${scoreVal}점)`,
    rows: 19,
    cols: 19,
    targetColor,
    expectedMaxScore: scoreVal,
    expectedStartingPoints: analysis.startingPoints,
    grid,
    difficulty,
    signature,
  };
}

export function generateRandomBoard(
  rows = 19,
  cols = 19,
  difficulty = 1,
  targetColor: StoneColor = 'black',
  avoidSignatures: string[] = []
): BoardPreset {
  return generateCarvedRandomBoard(difficulty, targetColor, avoidSignatures, rows, cols);
}

export const PRESET_BOARDS: BoardPreset[] = [
  makeOfficial19x19Board(),
  makePage11Preset(),
  makePage8ePreset(),
  makePage9fPreset(),
  makePage7cPreset(),
  makePage7dPreset(),
];
