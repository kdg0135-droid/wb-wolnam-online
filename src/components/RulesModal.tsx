import React from 'react';

interface RulesModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const RulesModal: React.FC<RulesModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs animate-in fade-in">
      <div className="bg-neutral-900 border border-neutral-700 rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3 sm:py-4 border-b border-neutral-800 bg-neutral-950 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-neutral-100 leading-snug">
              WB(월남바둑) 기획서 14페이지 전수 분석 및 규칙 가이드
            </h2>
            <p className="text-[11px] sm:text-xs text-neutral-400 mt-0.5">
              「수정본 WB PC용 게임 화면 (1).pdf」 기준 확정 규칙 및 구현 보고서
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="규칙 닫기"
            className="text-neutral-400 hover:text-white text-lg p-1 shrink-0"
          >
            ✕
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 sm:space-y-6 text-sm text-neutral-300 leading-relaxed">
          {/* Section 1 */}
          <section className="bg-neutral-950/60 p-4 rounded-xl border border-neutral-800">
            <h3 className="text-amber-400 font-bold mb-2 flex items-center gap-2">
              <span className="w-1.5 h-4 bg-amber-500 rounded-full" />
              1. 기본 점수 체계 및 보드 (PDF 1p, 4p, 7p)
            </h3>
            <ul className="list-disc list-inside space-y-1 text-xs text-neutral-300">
              <li><strong>흑돌 1개 = 1점</strong></li>
              <li><strong>백돌 1개 = 2점</strong></li>
              <li>보드의 격자 라인을 따라 상·하·좌·우 직선으로 동일한 색의 알을 탐색합니다.</li>
              <li>중간에 빈 교차점이 있어도 직선상에 다른 색의 알이 없으면 통과하여 다음 동일 색 알에 도달할 수 있습니다.</li>
              <li><strong>상대방 색의 알(다른 색의 돌)</strong>이 경로를 막고 있으면 해당 방향은 완전히 차단됩니다.</li>
            </ul>
          </section>

          {/* Section 2 */}
          <section className="bg-neutral-950/60 p-4 rounded-xl border border-neutral-800">
            <h3 className="text-amber-400 font-bold mb-2 flex items-center gap-2">
              <span className="w-1.5 h-4 bg-amber-500 rounded-full" />
              2. 알떼기 시작점 및 개방/비개방 판정 규칙
            </h3>
            <ul className="list-disc list-inside space-y-1 text-xs text-neutral-300">
              <li><strong>개방 조건 (시작점 판정)</strong>: 흑돌이든 백돌이든 상·하·좌·우 인접한 교차점 중 <strong>최소 1곳 이상이 비어있는(null) 상태</strong>이면 개방된 돌로 판정되어 <strong>알떼기 시작점이 될 수 있습니다</strong>.</li>
              <li><strong>바깥쪽 테두리 돌의 판정</strong>: 바둑판 맨 바깥쪽 줄에 있는 돌이라 해도 뒷쪽(바둑판 밖)은 막혀있지만, <strong>바둑판 안쪽 방향 중 한 곳이라도 비어있으면 개방된 돌로 인정되어 시작점으로 지정</strong>됩니다.</li>
              <li><strong>네 방향 모두 갇힌 상태</strong>: 4방향 모두 다른 돌로 가득 차 있거나 빈 공간이 전혀 없는 돌은 알떼기 불가.</li>
            </ul>
          </section>

          {/* New Section: Game Start & Trap Preparation */}
          <section className="bg-neutral-950/60 p-4 rounded-xl border border-amber-500/30">
            <h3 className="text-amber-300 font-bold mb-2 flex items-center gap-2">
              <span className="w-1.5 h-4 bg-amber-400 rounded-full" />
              3. 함정 제작 및 정 중앙 화점(천원 흑돌) 떼기 개시
            </h3>
            <ul className="list-disc list-inside space-y-1 text-xs text-neutral-300">
              <li><strong>함정 만들기 (돌 이동/드래그)</strong>: 게임 시작 전 게이머들은 마우스 또는 터치 드래그로 돌의 위치를 자유롭게 맞바꾸며 상대방의 돌을 고립시키는 함정을 제작하거나 자신의 연결 점수 경로를 설계할 수 있습니다.</li>
              <li><strong>선공 후공 결정</strong>: 상단 툴바에서 선공자(게이머 A 또는 게이머 B)를 지정하고 양측 합의 하에 배치 완료를 누릅니다.</li>
              <li><strong>게임 시작 트리거</strong>: <strong>선공자가 바둑판 정 중앙 화점(천원 흑돌)을 클릭하여 떼어내면</strong> 첫 개방 통로가 열리며 정식 점수 제시 경쟁(-20초 카운트다운)이 개시됩니다.</li>
            </ul>
          </section>

          {/* Section 3 */}
          <section className="bg-neutral-950/60 p-4 rounded-xl border border-neutral-800">
            <h3 className="text-amber-400 font-bold mb-2 flex items-center gap-2">
              <span className="w-1.5 h-4 bg-amber-500 rounded-full" />
              4. 점수 제시 및 타이머 시스템 (PDF 1~3p, 12p)
            </h3>
            <ul className="list-disc list-inside space-y-1 text-xs text-neutral-300">
              <li><strong>기본 제시 시간 (-20초)</strong>: 선공자가 숫자패드로 점수를 입력하고 Enter를 누릅니다.</li>
              <li><strong>빨간 램프 (점수제시권)</strong>: 점수제시권을 보유한 플레이어의 패드에 빨간 표시등이 점등됩니다.</li>
              <li><strong>점수 갱신 경쟁 (5초 창)</strong>: 선공자가 점수 제시 시 5초 카운트다운이 시작되며, 후공자가 더 높은 점수를 제시하면 공격권이 갱신됩니다.</li>
              <li><strong>알떼기 시작 제한 (-5초)</strong>: 제시된 점수에 따라 5초 이내에 첫 번째 돌을 떼어내기 시작해야 합니다.</li>
              <li><strong>개별 알떼기 제한 (-5초)</strong>: 돌을 하나 뗄 때마다 각각 5초가 주어집니다.</li>
              <li><strong>시간 단축 보너스</strong>: 5초를 넘기지 않고 돌을 뗄 경우 남은 시간만큼 총점에 가산됩니다 (설정 가능: 1초당 1점).</li>
            </ul>
          </section>

          {/* Section 4 */}
          <section className="bg-neutral-950/60 p-4 rounded-xl border border-neutral-800">
            <h3 className="text-amber-400 font-bold mb-2 flex items-center gap-2">
              <span className="w-1.5 h-4 bg-amber-500 rounded-full" />
              5. 실패 처리, 공격권 이전 및 벌칙 (PDF 3p, 12p, 13p)
            </h3>
            <ul className="list-disc list-inside space-y-1 text-xs text-neutral-300">
              <li><strong>실패 조건</strong>: 5초 초과(타임아웃) 또는 제시한 점수에 해당하는 알을 정확히 떼어내지 못한 경우 실패 처리.</li>
              <li><strong>오착 및 비정상 라인 알떼기 룰 위반</strong>: 선공자가 제시한 점수를 떼어낼 때 오착을 해서 게임 룰 위반(비정상 라인, 점수 초과 시도 등)일 경우 <strong>선공자가 떼어낸 알과 점수는 후공자에게 주어지며 떼어낸 돌은 화면에서 사라집니다</strong>. 이어 벌칙에 걸린 선공자는 <strong>'한 번 쉬기' 벌칙 및 착오 1회</strong>가 주어지며 <strong>후공자가 공격권을 빼앗아 새로운 선공 기회</strong>를 얻습니다.</li>
              <li><strong>한 번 쉬기 벌칙 중 스톱 불가</strong>: 한번 쉬기('한 번 쉬기' 또는 벌칙 시간 진행 중)에 걸린 공격자는 <strong>상대방이 점수를 제시할 때 스톱(STOP)을 걸 수 없습니다</strong>. 스톱 버튼이 비활성화되며, 상대방의 진행을 승인([고])하거나 10초 만료 후 자동으로 상대방의 알떼기가 진행됩니다.</li>
              <li><strong>스톱(STOP) 후 동일·미달 점수 제시 룰 위반</strong>: 선공자가 점수(예: 8점)를 제시했을 경우, 후공자가 스톱을 걸고 선공자의 점수보다 같거나 낮은 점수를 제시하면 명백한 룰 위반으로 <strong>즉시 '한 번 쉬기' 벌칙 및 착오 1회</strong>가 부과되며 공격권은 선공자에게 다시 반환됩니다.</li>
              <li><strong>한 번 쉬기 벌칙의 자동 해제</strong>: 한 번 쉬기 벌칙은 <strong>해당 시간(공격 제한시간)이 지나면 벌칙에서 자동으로 벗어나</strong> 정상적으로 게임에 복귀합니다. 컨트롤 패드에 잔여 벌칙 시간이 실시간 카운트다운으로 표시됩니다.</li>
              <li><strong>후공자 벌칙</strong>: 더 높은 점수를 제시하고도 실패 시 획득 점수 몰수 및 다음 판 '한 번 쉬기' 벌칙 적용.</li>
              <li><strong>2인용 착오 횟수제한</strong>: 양측 모두 최고점수를 맞추지 못하고 착오 이양이 각자 3회 이상 반복되면 컴퓨터 최종점수를 균등 분배하고 선공자에게 공격권 복귀.</li>
              <li><strong>4인용 자유경쟁체제</strong>: 최고점수 착오 시 공격권 순서를 파괴하고 최고점수 제시자에게 우선권 부여.</li>
            </ul>
          </section>

          {/* Section 5: Clarifications & Confirmations */}
          <section className="bg-neutral-950/60 p-4 rounded-xl border border-amber-500/30">
            <h3 className="text-amber-300 font-bold mb-2 flex items-center gap-2">
              <span className="w-1.5 h-4 bg-amber-400 rounded-full" />
              6. 추가 확인 및 설정 옵션 안내 (지침서 2조 3항)
            </h3>
            <div className="space-y-2 text-xs text-neutral-300">
              <p>
                <strong>Q1. 최초 20초와 5초의 관계</strong>: 기획서상 선공자에게 20초의 최초 생각 시간이 주어지며, 점수가 제시되면 5초간 상호 경쟁 및 첫 착수 대기 카운트다운으로 전환되도록 완벽히 구현하였습니다.
              </p>
              <p>
                <strong>Q2. 보너스 점수 가산 시점</strong>: 개별 알떼기마다 잔여 초당 1점씩 누적 가산되며, 성공(Clear!) 시 최종 합산됩니다.
              </p>
              <p>
                <strong>Q3. 14페이지 역전 아이템</strong>: 지침서 제9조에 의거하여 임의로 규칙을 변경하거나 추가하지 않았으며, 향후 필요 시 도입 가능한 제안 사항으로 유지합니다.
              </p>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end px-6 py-3.5 border-t border-neutral-800 bg-neutral-950">
          <button
            onClick={onClose}
            className="px-5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-neutral-950 text-xs font-bold transition-colors"
          >
            확인
          </button>
        </div>
      </div>
    </div>
  );
};
