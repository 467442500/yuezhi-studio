import { asset } from './asset'
import { useRef, useState, type ChangeEvent } from 'react'
import { Check, ArrowUp, ArrowDown, Trash2, ImagePlus, RefreshCw } from 'lucide-react'
import { readPhoto, shownPhotos, colors, type Work, type Picture } from './model'
function Choices({
  options,
  active,
  change,
}: {
  options: string[]
  active: number
  change: (i: number) => void
}) {
  return (
    <div className="choices">
      {options.map((t, i) => (
        <button key={t} aria-pressed={active === i} onClick={() => change(i)}>
          {t}
        </button>
      ))}
    </div>
  )
}
function Photos({ work, onChange }: { work: Work; onChange: (items: Picture[]) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const target = useRef(-1)
  const [problem, issue] = useState(''),
    [busy, setBusy] = useState(false),
    [focus, crop] = useState('')
  const photos = shownPhotos(work),
    one = work.kind === 'expand',
    items = work.photos
  const current = photos.find((p) => p.id === focus)
  function open(i = -1) {
    target.current = i
    if (input.current) {
      input.current.multiple = i < 0 && !one
      input.current.click()
    }
  }
  async function load(ev: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(ev.target.files || [])
    ev.target.value = ''
    if (!files.length) return
    const position = target.current
    const base = position === -2 ? items : []
    if (base.length + files.length > 12) {
      issue('相册最多放 12 张照片，请少选几张。')
      return
    }
    issue('')
    setBusy(true)
    try {
      const incoming: Picture[] = []
      for (const f of files) incoming.push(await readPhoto(f))
      if (one || position >= 0) {
        const arr = [...items]
        arr[one ? 0 : position] = incoming[0]
        onChange(arr)
      } else onChange([...base, ...incoming])
      crop('')
    } catch (e) {
      issue(
        e instanceof Error && e.message.startsWith('请选')
          ? e.message
          : '有图片无法打开，请换用 JPG 或 PNG 格式。',
      )
    } finally {
      setBusy(false)
    }
  }
  function move(i: number, j: number) {
    const next = [...items]
    ;[next[i], next[j]] = [next[j], next[i]]
    onChange(next)
  }
  function point(x: number, y: number) {
    onChange(items.map((p) => (p.id === focus ? { ...p, x, y } : p)))
  }
  return (
    <fieldset className="photos" disabled={busy}>
      <input
        type="file"
        hidden
        ref={input}
        onChange={load}
        accept="image/jpeg,image/webp,image/png,image/gif,image/avif"
      />
      <div className="line">
        <h3>
          {one ? '封面图' : '相册照片'} {!one && <small>{photos.length} / 12</small>}
        </h3>
        <button className="text-btn" onClick={() => open()}>
          <RefreshCw size={15} />
          {one ? '更换封面' : '全部替换'}
        </button>
      </div>
      {!one && <p className="sub">可多选照片，点缩略图替换单张。</p>}
      <div className="pictures">
        {photos.map((p, i) => (
          <div key={p.id} className="photo-row">
            <button
              className="replace"
              title="替换照片"
              onClick={() => open(i)}
              aria-label={'替换照片 ' + (i + 1)}
            >
              <img alt="" src={asset(p.src)} />
              <span>替换</span>
            </button>
            <div className="pictitle">
              <span>{p.name}</span>
              {!work.fit && (
                <button className="crop" onClick={() => crop(focus === p.id ? '' : p.id)}>
                  {focus === p.id ? '完成' : '调整取景'}
                </button>
              )}
            </div>
            {!one && (
              <>
                <button
                  className="icon"
                  disabled={i === 0}
                  onClick={() => move(i, i - 1)}
                  aria-label={'上移照片 ' + (i + 1)}
                >
                  <ArrowUp />
                </button>
                <button
                  className="icon"
                  disabled={i === photos.length - 1}
                  onClick={() => move(i, i + 1)}
                  aria-label={'下移照片 ' + (i + 1)}
                >
                  <ArrowDown />
                </button>
                <button
                  className="icon"
                  disabled={photos.length < 2}
                  onClick={() => onChange(items.filter((img) => img.id !== p.id))}
                  aria-label={'移除照片 ' + (i + 1)}
                >
                  <Trash2 />
                </button>
              </>
            )}
          </div>
        ))}
      </div>
      {current && !work.fit && (
        <div className="crop-panel">
          <div>
            保留照片的哪一部分？<p className="sub">选择重点位置，在预览中查看。</p>
          </div>
          <div className="focus-grid">
            {['左上', '上方', '右上', '左侧', '中心', '右侧', '左下', '下方', '右下'].map(
              (s, i) => {
                const x = (i % 3) * 50,
                  y = Math.floor(i / 3) * 50
                return (
                  <button
                    key={s}
                    aria-label={s}
                    aria-pressed={x === current.x && y === current.y}
                    onClick={() => point(x, y)}
                  >
                    ·
                  </button>
                )
              },
            )}
          </div>
        </div>
      )}
      {!one && photos.length < 12 && (
        <button className="add-images" onClick={() => open(-2)}>
          <ImagePlus />
          添加照片
        </button>
      )}
      {busy && <p>正在处理照片…</p>}
      {problem && <p role="alert">{problem}</p>}
    </fieldset>
  )
}

export function EffectFields({
  w,
  change,
}: {
  w: Work
  change: (change: Partial<Work>, field?: string) => void
}) {
  const k = w.kind
  function field(
    name: string,
    key:
      | 'text'
      | 'sender'
      | 'body'
      | 'question'
      | 'answer'
      | 'quiz'
      | 'to'
      | 'title'
      | 'options'
      | 'feedback',
    max: number,
    rows = 1,
    index?: 0 | 1,
  ) {
    const value = index == null ? (w[key] as string) : w[key][index]
    function set(e: ChangeEvent<HTMLTextAreaElement | HTMLInputElement>) {
      const s = e.target.value
      if (index == null) change({ [key]: s }, key)
      else {
        const arr = [...w[key]]
        arr[index] = s
        change({ [key]: arr }, key + index)
      }
    }
    const props = {
      value,
      maxLength: max,
      onChange: set,
      placeholder: '填写' + name,
      'aria-label': name,
    }
    return (
      <label className="field">
        <span>
          {name}
          <small>
            {value.length} / {max}
          </small>
        </span>
        {rows > 1 ? <textarea rows={rows} {...props} /> : <input {...props} />}
      </label>
    )
  }
  return (
    <>
      {k === 'letter' && (
        <>
          {field('收信人', 'to', 12)}
          {field('寄语', 'text', 400, 4)}
          {field('署名', 'sender', 14)}
        </>
      )}
      {k === 'quiz' && (
        <>
          {field('题目', 'quiz', 64, 2)}
          {field('选项 A', 'options', 20, 1, 0)}
          {field('解析 A', 'feedback', 100, 2, 0)}
          {field('选项 B', 'options', 20, 1, 1)}
          {field('解析 B', 'feedback', 100, 2, 1)}
        </>
      )}
      {k === 'reveal' && (
        <>
          {field('问题', 'question', 64, 2)}
          {field('答案', 'answer', 150, 4)}
        </>
      )}
      {k === 'expand' && field('展开后的正文（选填）', 'body', 4000, 5)}
      {(k === 'roll' || k === 'swipe' || k === 'expand') && (
        <>
          <Photos key={k} work={w} onChange={(photos) => change({ photos })} />
          <h3>图片显示</h3>
          <Choices
            options={['铺满画面', '保留全图']}
            active={+w.fit}
            change={(i) => change({ fit: !!i })}
          />
        </>
      )}
      {k === 'roll' && (
        <>
          <h3>滚动速度</h3>
          <Choices
            options={['慢一点', '适中', '快一点']}
            active={[7, 4, 2].indexOf(w.speed)}
            change={(i) => change({ speed: [7, 4, 2][i] })}
          />
          <h3>滚动方向</h3>
          <Choices
            options={['向左', '向右']}
            active={+w.reverse}
            change={(i) => change({ reverse: !!i })}
          />
        </>
      )}
      {k !== 'roll' && k !== 'expand' && (
        <>
          <h3>强调色</h3>
          <div className="palette">
            {colors.map((c, i) => (
              <button
                key={c}
                aria-label={['紫色', '绿色', '橙色', '蓝色', '粉色', '墨色'][i]}
                aria-pressed={w.color === c}
                style={{ background: c }}
                onClick={() => change({ color: c })}
              >
                {w.color === c && <Check />}
              </button>
            ))}
          </div>
        </>
      )}
    </>
  )
}
