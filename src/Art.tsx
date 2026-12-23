import { asset } from './asset'
import { ChevronLeft, ChevronRight, ChevronsDown, MousePointer2 } from 'lucide-react'
import type { Kind } from './model'
import './art.css'
import television from './tv.svg?raw'

function Spark({ x, y, n = 25, c = '#fff' }: { x: number; y: number; n?: number; c?: string }) {
  return (
    <svg
      className="spark"
      style={{ left: x + '%', top: y + '%', width: n / 4 + '%' }}
      viewBox="0 0 30 32"
    >
      <path fill={c} d="M15 0Q16 14 30 16Q16 17 15 32Q13 18 0 16Q14 14 15 0" />
    </svg>
  )
}
function Stamp() {
  return (
    <svg className="stamp" viewBox="0 0 90 60" fill="none" stroke="currentColor" strokeWidth="1.6">
      <circle cx="61" cy="30" r="26" />
      <circle cx="61" cy="30" r="21" strokeDasharray="2.2 2" />
      <path d="m47 33 27-13-10 21-6-10 16-11M1 23q14-9 26-2t18 1M1 30q14-9 26-2t17 1M1 37q14-9 26-2t18 1" />
    </svg>
  )
}
export function Art({ kind }: { kind: Kind }) {
  return (
    <div className={'art ' + kind} aria-hidden="true">
      {kind === 'overlay' && (
        <div className="tv-art">
          <div dangerouslySetInnerHTML={{ __html: television }} />
          <img alt="" src={asset('/album/lake.jpg')} />
        </div>
      )}
      {kind === 'roll' && (
        <>
          <svg className="trail" viewBox="0 0 420 245">
            <path
              d="M-15 65Q170-3 299 41T433 34M-30 209Q92 248 214 196T440 205"
              stroke="#fff"
              strokeWidth="2"
              fill="none"
              opacity=".8"
            />
          </svg>
          <div className="film">
            <div>
              {[
                'sea',
                'alps',
                'island',
                'lake',
                'valley',
                'sea',
                'alps',
                'island',
                'lake',
                'valley',
              ].map((k, i) => (
                <img key={i} alt="" src={asset('/album/' + k + '.jpg')} />
              ))}
            </div>
          </div>
          <Spark x={77} y={5} n={34} />
          <Spark x={85} y={15} n={17} />
          <Spark x={12} y={79} n={30} c="#ffed79" />
        </>
      )}
      {kind === 'reveal' && (
        <>
          <svg
            className="confetti"
            viewBox="0 0 400 235"
            fill="none"
            strokeLinecap="round"
            strokeWidth="5"
          >
            <path stroke="#ff8459" d="m72 50 11 15m231 78 16 15M99 156l-17 12" />
            <path stroke="#7657dc" d="M65 100q12 12 20 7t11 8M287 71q12 4 14-4t12-4M285 185l-3 9" />
            <path stroke="#fff" d="M49 133l8-3m237-90 6-10M130 36l3 5" />
          </svg>
          <div className="question">
            <div>?</div>
          </div>
          <Spark x={17} y={53} n={38} />
          <Spark x={69} y={28} n={30} c="#fff" />
          <MousePointer2 className="cursor-art" fill="white" />
        </>
      )}
      {kind === 'letter' && (
        <>
          <div className="envelope">
            <div className="mailnote">
              <span>致未来的你</span>
              <em>Dear Future Me</em>
            </div>
            <div className="mailflap" />
            <div className="seal">♥</div>
          </div>
          <Stamp />
          <Spark x={14} y={26} />
          <Spark x={20} y={20} n={15} />
          <Spark x={79} y={70} n={30} />
        </>
      )}
      {kind === 'swipe' && (
        <>
          <div className="stack">
            {['island', 'sea', 'beach'].map((k) => (
              <img key={k} alt="" src={asset('/album/' + k + '.jpg')} />
            ))}
          </div>
          <span className="slide-arrow arr-l">
            <ChevronLeft />
          </span>
          <span className="slide-arrow arr-r">
            <ChevronRight />
          </span>
        </>
      )}
      {kind === 'quiz' && (
        <>
          <div className="quiz-card a">A</div>
          <div className="quiz-card b">B</div>
          <Spark x={17} y={18} n={26} />
          <Spark x={76} y={63} n={32} />
          <Spark x={72} y={76} n={14} />
          <svg className="quiz-lines" width="100%" height="100%" viewBox="0 0 400 235">
            <path
              d="M285 40l12-15m0 25 20-9M85 164l-13 9m20 1-7 12"
              fill="none"
              stroke="#fff"
              strokeWidth="5"
              strokeLinecap="round"
            />
          </svg>
        </>
      )}
      {kind === 'expand' && (
        <>
          <div className="guidebook">
            <div className="tape" />
            <span>山野漫游</span>
            <small>WEEKEND GUIDE</small>
            <img alt="" src={asset('/album/mountain.jpg')} />
            <div className="folded" />
            <ChevronsDown />
          </div>
          <Spark x={17} y={25} />
          <Spark x={78} y={62} n={32} />
        </>
      )}
    </div>
  )
}
