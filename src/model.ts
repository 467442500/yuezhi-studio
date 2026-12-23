export const templates = [
  {
    id: 'roll',
    name: '滚动相册',
    group: '照片展示',
    needs: '2–12 张照片',
    hint: '一组照片循环滚动，适合活动回顾、旅行记录和作品展示。',
    keywords: '自动 连续 滑动 轮播 滚动播放',
    title: '一路上的好风景',
  },
  {
    id: 'reveal',
    name: '点击揭晓答案',
    group: '点击互动',
    needs: '问题和答案',
    hint: '点一下问号，看看藏在后面的答案。适合科普和趣味猜谜。',
    keywords: '问答 猜谜 揭秘 盲盒',
    title: '今天的小问题',
  },
  {
    id: 'letter',
    name: '拆开毕业来信',
    group: '组合场景',
    needs: '寄语 · 可添加其他效果',
    hint: '轻触信封，展开寄语和滚动相册。你还可以在信里加入问答、图文等内容。',
    keywords: '相册 信件 信封 毕业 照片 邀请函',
    title: '写给未来的你',
  },
  {
    id: 'swipe',
    name: '左右滑动相册',
    group: '照片展示',
    needs: '2–12 张照片',
    hint: '左右滑动，逐张看图。电脑上可以用触控板或底部滚动条浏览。',
    keywords: '横滑 手动 滑动 轮播 图集',
    title: '海边的慢时光',
  },
  {
    id: 'quiz',
    name: '二选一问答',
    group: '点击互动',
    needs: '题目和两个选项',
    hint: '点选一个答案看对应解析。反馈仅在本次阅读中显示，不记录投票。',
    keywords: '选择 答题 互动 知识 判断 投票',
    title: '自然知识小测',
  },
  {
    id: 'expand',
    name: '点击展开详情',
    group: '图文展开',
    needs: '封面 · 可添加其他效果',
    hint: '轻触封面展开正文。可以把照片、相册和问答放在里面，读者点击后才能看到。',
    keywords: '展开 长图 详情 折叠 活动',
    title: '周末山野漫游计划',
  },
] as const
export type Kind = (typeof templates)[number]['id']
export const meta = (k: Kind) => templates.find((t) => t.id === k)!
export const album = (k: Kind) => k === 'letter' || k === 'swipe' || k === 'roll'
export const colors = ['#6351e8', '#19796c', '#bc5031', '#27589b', '#ac436a', '#263238']
export interface Picture {
  id: string
  src: string
  name: string
  x: number
  y: number
  wx?: string
}
export interface Work {
  id: string
  kind: Kind
  title: string
  color: string
  photos: Picture[]
  speed: number
  reverse: boolean
  fit: boolean
  body: string
  to: string
  sender: string
  text: string
  question: string
  answer: string
  quiz: string
  options: [string, string]
  feedback: [string, string]
  updated: number
}
export const defaultPhotos = (kind: Kind): Picture[] => {
  const keys =
    kind === 'swipe'
      ? ['beach', 'island', 'sea']
      : kind === 'letter'
        ? ['town', 'lake', 'alps', 'mountain']
        : kind === 'expand'
          ? ['mountain']
          : ['island', 'alps', 'sea', 'lake']
  return keys.map((id) => ({ id, name: id + '.jpg', src: '/album/' + id + '.jpg', x: 50, y: 50 }))
}
export function createWork(kind: Kind): Work {
  return {
    id: crypto.randomUUID(),
    kind,
    title: meta(kind).title,
    updated: Date.now(),
    color: colors[0],
    photos: defaultPhotos(kind),
    speed: 4,
    reverse: false,
    fit: false,
    body: '周六早上九点，在山脚下的咖啡馆见。沿溪谷上行，在松林旁的草地上野餐。\n\n记得穿一双舒适的鞋，带上水和你最喜欢的小零食。',
    to: '亲爱的同学',
    sender: '永远的老朋友',
    text: '还记得那年夏天，我们坐在操场边，聊着很远很远的未来。\n\n愿你带着这份热爱，去看更大的世界。毕业快乐！',
    question: '什么东西，越洗越脏？',
    answer: '水。它洗净了别的东西，却把污渍留给了自己。',
    quiz: '海豚属于哪一类动物？',
    options: ['鱼类', '哺乳动物'],
    feedback: [
      '再想想，海豚用肺呼吸，还要定期浮出水面换气。',
      '答对了！海豚和鲸一样，用肺呼吸，也用乳汁喂养幼崽。',
    ],
  }
}
export const shownPhotos = (w: Work) =>
  album(w.kind) ? w.photos : w.kind === 'expand' ? w.photos.slice(0, 1) : []
export function changeKind(w: Work, k: Kind): Work {
  if (w.kind === k) return w
  const photos =
    w.photos.every((p) => p.src.startsWith('/album/')) &&
    album(k) &&
    !album(w.kind) &&
    w.photos.length === 1
      ? [...w.photos, ...defaultPhotos(k).filter((p) => p.id !== w.photos[0].id)]
      : [...w.photos]
  return { ...w, kind: k, photos, title: w.title === meta(w.kind).title ? meta(k).title : w.title }
}
export function validate(w: Work) {
  if (w.kind !== 'letter' && album(w.kind) && w.photos.length < 2)
    return '请再添加照片，相册至少需要 2 张'
  if (w.kind === 'expand' && !w.photos.length) return '请先选择封面图'
  const fields = {
    letter: [w.to, w.text, w.sender],
    quiz: [w.quiz, ...w.options, ...w.feedback],
    expand: [],
    reveal: [w.question, w.answer],
    roll: [],
    swipe: [],
  }
  if (fields[w.kind].some((v) => !v.trim())) return '还有文字没有填完，请检查内容'
  return ''
}
export async function readPhoto(file: File): Promise<Picture> {
  if (!/^image\/(jpeg|png|webp|avif|gif)$/.test(file.type) || file.size > 25 * 1024 * 1024)
    throw new Error('请选用小于 25 MB 的 JPG、PNG、WebP、AVIF 或 GIF 图片')
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    let factor = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    let src = ''
    do {
      canvas.width = Math.max(1, Math.round(image.naturalWidth * factor))
      canvas.height = Math.max(1, Math.round(image.naturalHeight * factor))
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
      src = canvas.toDataURL('image/jpeg', 0.88)
      factor *= 0.8
    } while (src.length > 1200000 && factor > 0.01)
    return { id: crypto.randomUUID(), name: file.name, src, x: 50, y: 50 }
  } finally {
    URL.revokeObjectURL(url)
  }
}
