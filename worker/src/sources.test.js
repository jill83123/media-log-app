import { describe, expect, it, vi } from 'vitest'
import { bgmType, parseBangumi, slim, parseBooks, parseDetail, parseDoubanBooks, parseDoubanSuggest, parseGoodreads, parseOpenLibrary, parseGamer, parseGamerApi, parseGamerDetail, parseGamerVideo, parseBookWalker, parseBookWalkerApi, parseKingstone, detail, search, upgradeKingstoneCover, upgradeBookWalkerCover } from './sources.js'

describe('Bangumi', () => {
  it('maps a subject to a result', () => {
    const [r] = parseBangumi({
      data: [{ id: 462618, name: 'サイレント・ウィッチ', name_cn: 'Silent Witch', date: '2022-04-01', platform: '漫画', images: { common: 'http://lain.bgm.tv/common.jpg', large: 'http://lain.bgm.tv/large.jpg' }, infobox: [{ key: '作者', value: '依空まつり' }] }],
    })
    expect(r).toMatchObject({ source: 'bangumi', id: '462618', title: 'Silent Witch', originalTitle: 'サイレント・ウィッチ', year: '2022', type: 'manga', creators: '依空まつり', cover: 'https://lain.bgm.tv/large.jpg' })
  })
  it('leads with the producer, but with the director for films', () => {
    const infobox = [{ key: '导演', value: '山田' }, { key: '制作', value: 'AIC' }]
    const creators = (platform) => parseBangumi({ data: [{ id: 1, name: 'x', platform, infobox }] })[0].creators
    expect(creators('TV')).toBe('AIC')
    expect(creators('剧场版')).toBe('山田')
  })
  it('gives an anime its studio, not the author of the original work', () => {
    const creators = (infobox) => parseBangumi({ data: [{ id: 1, name: 'x', platform: 'TV', infobox }] })[0].creators
    const base = [{ key: '原作', value: '山田鐘人' }, { key: '导演', value: '斎藤圭一郎' }]
    expect(creators([...base, { key: '动画制作', value: 'MADHOUSE' }])).toBe('MADHOUSE')
    // no studio listed: the director, and only then the original work
    expect(creators(base)).toBe('斎藤圭一郎')
    expect(creators([base[0]])).toBe('山田鐘人')
  })
  it('sends every role the page names, without the bracketed notes', () => {
    const infobox = [
      { key: '原作', value: '山田鐘人（小学馆「周刊少年Sunday」连载中）' },
      { key: '导演', value: '斎藤圭一郎' },
      { key: '动画制作', value: 'MADHOUSE' },
      { key: '出版社', value: [{ v: '小学馆' }, { v: '东立' }] },
    ]
    const r = parseBangumi({ data: [{ id: 1, name: 'x', platform: 'TV', infobox }] })[0]
    expect(r.roles).toEqual({ author: '山田鐘人', director: '斎藤圭一郎', studio: 'MADHOUSE', publisher: '小学馆、东立' })
    expect(parseBangumi({ data: [{ id: 1, name: 'x', platform: 'TV', infobox: [] }] })[0].roles).toBeUndefined()
  })
  it('derives the type from the platform', () => {
    expect(bgmType('TV')).toBe('anime')
    expect(bgmType('小说')).toBe('lightnovel')
    expect(bgmType('剧场版')).toBe('movie')
    expect(bgmType('', 'book')).toBe('book')
  })
})

describe('Douban', () => {
  it('reads the movie suggest list', () => {
    const [r] = parseDoubanSuggest([{ id: '35593344', title: '奥本海默', sub_title: 'Oppenheimer', year: '2023', img: 'https://img2.doubanio.com/view/photo/s_ratio_poster/public/p1.jpg', episode: '' }])
    expect(r).toMatchObject({ id: '35593344', title: '奥本海默', originalTitle: 'Oppenheimer', year: '2023', type: 'movie' })
    expect(r.cover).toContain('l_ratio_poster')
  })
  it('reads the book search page and skips series rows', () => {
    const data = {
      items: [
        { tpl_name: 'search_simple', id: 1, title: '[丛书] x', url: 'u' },
        { tpl_name: 'search_subject', id: 2, title: 'Silent Witch', abstract: '依空まつり / 台灣角川 / 2022-5 / NT$220', cover_url: 'https://img3.doubanio.com/view/subject/m/public/s1.jpg', url: 'https://book.douban.com/subject/2/' },
      ],
    }
    const html = `<script>\nwindow.__DATA__ = ${JSON.stringify(data)};\n</script>`
    const rows = parseDoubanBooks(html, 'lightnovel')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ id: '2', creators: '依空まつり', year: '2022', type: 'lightnovel' })
    expect(rows[0].cover).toContain('/l/public/')
  })
  it('returns nothing for a page without data', () => {
    expect(parseDoubanBooks('<html></html>')).toEqual([])
  })
})

describe('博客來', () => {
  const html = `<div class="table-td" id="prod-itemlist-0011055852">
<div class="box"><img class="b-lazy" src="data:image/gif;base64,AAA" data-src="https://im1.book.com.tw/image/getImage?i=https://www.books.com.tw/img/001/105/58/0011055852.jpg&amp;w=187&amp;h=187"></div>
<h4><a target="_blank" href="//x" title="Silent Witch (10) 沉默魔女的祕密"><em>Silent</em></a></h4>
<p class="author"><a rel='go_author' href='//x' title='依空まつり'>依空まつり</a><a rel='go_author' href='//y' title='藤実なんな'>x</a></p></div>`
  it('parses id, title, cover and authors', () => {
    const [r] = parseBooks(html)
    expect(r).toMatchObject({ id: '0011055852', title: 'Silent Witch (10) 沉默魔女的祕密', creators: '依空まつり、藤実なんな', url: 'https://www.books.com.tw/products/0011055852' })
    expect(r.cover).toBe('https://www.books.com.tw/img/001/105/58/0011055852.jpg')
  })
})

describe('Goodreads / Open Library', () => {
  it('parses autocomplete rows', () => {
    const [r] = parseGoodreads([{ bookId: '1', bookTitleBare: 'T', imageUrl: 'https://i.gr-assets.com/x._SY75_.jpg', bookUrl: '/book/show/1-t', author: { name: 'A' }, description: { html: 'a<br>b' } }])
    expect(r).toMatchObject({ id: '1', title: 'T', creators: 'A', summary: 'a\nb', cover: 'https://i.gr-assets.com/x.jpg', url: 'https://www.goodreads.com/book/show/1-t' })
  })
  it('parses Open Library docs', () => {
    const [r] = parseOpenLibrary({ docs: [{ key: '/works/OL1W', title: 'T', cover_i: 7, author_name: ['A', 'B'], first_publish_year: 1999, isbn: ['978'] }] })
    expect(r).toMatchObject({ id: '/works/OL1W', year: '1999', creators: 'A、B', isbn: '978' })
    expect(r.cover).toBe('https://covers.openlibrary.org/b/id/7-L.jpg')
  })
})

describe('detail page', () => {
  it('reads JSON-LD and ISBN', () => {
    const d = parseDetail(`<script type="application/ld+json">{"name":"x","description":"簡介","author":[{"name":"甲"},{"name":"乙"}],"isbn":"9786264350044","datePublished":"2022-05"}</script>`)
    expect(d).toMatchObject({ summary: '簡介', creators: '甲、乙', isbn: '9786264350044', year: '2022' })
  })
  it('falls back to og:description and page text', () => {
    const d = parseDetail('<meta property="og:description" content="內容 &amp; 介紹"> ISBN13：9786264006385')
    expect(d).toMatchObject({ summary: '內容 & 介紹', isbn: '9786264006385' })
  })
  it('reads the cover from og:image', () => {
    expect(parseDetail('<meta property="og:image" content="http://x.com/a.jpg">').cover).toBe('https://x.com/a.jpg')
  })

  it('upgrades Douban og:image thumbnails to large posters', () => {
    expect(parseDetail('<meta property="og:image" content="https://img2.doubanio.com/view/photo/s_ratio_poster/public/p1.jpg">').cover).toBe(
      'https://img2.doubanio.com/view/photo/l_ratio_poster/public/p1.jpg',
    )
    expect(parseDetail('<meta property="og:image" content="https://img1.doubanio.com/view/subject/m/public/s1.jpg">').cover).toBe(
      'https://img1.doubanio.com/view/subject/l/public/s1.jpg',
    )
  })

  it('reads a high-resolution cover from a BOOK☆WALKER detail page', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<meta property="og:image" content="http://taiwan-image.bookwalker.com.tw/product/140166/140166_1.jpg">')))
    await expect(detail('bookwalker', '140166', 'https://www.bookwalker.com.tw/product/140166')).resolves.toMatchObject({
      cover: 'https://taiwan-image.bookwalker.com.tw/product/140166/140166_1.jpg',
    })
  })

  it('prefers BOOK☆WALKER zoom_big cover when present in detail HTML without extra HEAD requests', async () => {
    const fetchMock = vi.fn(async () =>
      new Response('<meta property="og:image" content="https://taiwan-image.bookwalker.com.tw/product/240792/240792_1.jpg"><img src="https://taiwan-image.bookwalker.com.tw/product/240792/zoom_big_240792.jpg">'),
    )
    vi.stubGlobal('fetch', fetchMock)
    await expect(detail('bookwalker', '240792', 'https://www.bookwalker.com.tw/product/240792')).resolves.toMatchObject({
      cover: 'https://taiwan-image.bookwalker.com.tw/product/240792/zoom_big_240792.jpg',
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('upgrades BOOK☆WALKER cover to zoom_big via HEAD when not in HTML', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url, init) => {
        if (init?.method === 'HEAD') {
          return String(url).endsWith('zoom_big_240792.jpg')
            ? new Response(null, { status: 200, headers: { 'Content-Type': 'image/jpeg' } })
            : new Response(null, { status: 404 })
        }
        return new Response('<meta property="og:image" content="https://taiwan-image.bookwalker.com.tw/product/240792/240792_1.jpg">')
      }),
    )
    await expect(detail('bookwalker', '240792', 'https://www.bookwalker.com.tw/product/240792')).resolves.toMatchObject({
      cover: 'https://taiwan-image.bookwalker.com.tw/product/240792/zoom_big_240792.jpg',
    })
  })

  it('keeps original BOOK☆WALKER cover when zoom_big is unavailable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })))
    await expect(upgradeBookWalkerCover('https://taiwan-image.bookwalker.com.tw/product/240792/240792_1.jpg')).resolves.toBe(
      'https://taiwan-image.bookwalker.com.tw/product/240792/240792_1.jpg',
    )
  })

  it('reads a high-resolution cover from a 金石堂 detail page', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<meta property="og:image" content="http://assets.kingstone.com.tw/book-large.jpg">')))
    await expect(detail('kingstone', '2018612690128', 'https://www.kingstone.com.tw/basic/2018612690128/')).resolves.toMatchObject({
      cover: 'https://assets.kingstone.com.tw/book-large.jpg',
    })
  })

  it('prefers Kingstone z.jpg when present in detail HTML without extra HEAD requests', async () => {
    const fetchMock = vi.fn(async () =>
      new Response('<meta property="og:image" content="https://cdn.kingstone.com.tw/book/images/product/20186/2018612690128/2018612690128m.jpg"><img data-zoom="https://cdn.kingstone.com.tw/book/images/product/20186/2018612690128/2018612690128z.jpg">'),
    )
    vi.stubGlobal('fetch', fetchMock)
    await expect(detail('kingstone', '2018612690128', 'https://www.kingstone.com.tw/basic/2018612690128/')).resolves.toMatchObject({
      cover: 'https://cdn.kingstone.com.tw/book/images/product/20186/2018612690128/2018612690128z.jpg',
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('upgrades Kingstone m.jpg to b.jpg via HEAD when z.jpg is unavailable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url, init) => {
        if (init?.method === 'HEAD') {
          return String(url).endsWith('b.jpg')
            ? new Response(null, { status: 200, headers: { 'Content-Type': 'image/jpeg' } })
            : new Response(null, { status: 404 })
        }
        return new Response('<meta property="og:image" content="https://cdn.kingstone.com.tw/book/images/product/20186/2018612690128/2018612690128m.jpg">')
      }),
    )
    await expect(detail('kingstone', '2018612690128', 'https://www.kingstone.com.tw/basic/2018612690128/')).resolves.toMatchObject({
      cover: 'https://cdn.kingstone.com.tw/book/images/product/20186/2018612690128/2018612690128b.jpg',
    })
  })

  it('falls back to original Kingstone cover when z.jpg and b.jpg are unavailable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })))
    await expect(upgradeKingstoneCover('https://cdn.kingstone.com.tw/book/images/product/20186/2018612690128/2018612690128m.jpg')).resolves.toBe(
      'https://cdn.kingstone.com.tw/book/images/product/20186/2018612690128/2018612690128m.jpg',
    )
  })
})

describe('slim', () => {
  it('keeps only title, cover, creators, year, type and link', () => {
    const r = slim({ source: 'bangumi', id: '1', title: 'T', originalTitle: 'O', cover: 'c', creators: 'A', year: '2022', summary: 's', isbn: '9', type: 'manga', url: 'u' })
    expect(r).toEqual({ source: 'bangumi', id: '1', title: 'T', cover: 'c', creators: 'A', year: '2022', type: 'manga', url: 'u' })
  })
})

import { refererFor } from './img.js'
describe('picture proxy host list', () => {
  it('lets Douban picture hosts through and nothing else', () => {
    expect(refererFor('https://img2.doubanio.com/view/subject/l/public/s1.jpg')).toContain('douban')
    expect(refererFor('http://img2.doubanio.com/a.jpg')).toBe('')
    expect(refererFor('https://evil.example.com/a.jpg')).toBe('')
    expect(refererFor('https://doubanio.com.evil.com/a.jpg')).toBe('')
    expect(refererFor('not a url')).toBe('')
  })
})

describe('巴哈姆特動畫瘋', () => {
  it('reads title, cover and episode count from a result card', () => {
    const html =
      "<div><a href='animeRef.php?sn=113826' class='theme-list-main' ><img class='theme-img lazyload' src='data:x' data-src='https://p2.bahamut.com.tw/B/ACG/c/67/0000140667.JPG' alt='x'><p class='theme-name'>Silent Witch 沉默魔女的祕密</p><p class='theme-time'>年份：2025/07</p><span class='theme-number'>\n共14集\n</span></a></div><a href='javascript:;' class='theme-list-main wish-card'>"
    expect(parseGamer(html)).toEqual([
      { source: 'gamer', id: '113826', title: 'Silent Witch 沉默魔女的祕密', cover: 'https://p2.bahamut.com.tw/B/ACG/c/67/0000140667.JPG', type: 'anime', eps: 14, year: '2025', url: 'https://ani.gamer.com.tw/animeRef.php?sn=113826' },
    ])
  })
  it('prefers the producer over the director', () => {
    const li = (t, c) => `<li class="type"><span class="title">${t}</span><p class="content">${c}</p></li>`
    expect(parseGamerDetail(li('導演監督', '金崎貴臣') + li('製作廠商', 'Studio五組'))).toEqual({ creators: 'Studio五組', roles: { director: '金崎貴臣', studio: 'Studio五組' } })
    expect(parseGamerDetail(li('導演監督', '金崎貴臣'))).toEqual({ creators: '金崎貴臣', roles: { director: '金崎貴臣' } })
    expect(parseGamerDetail('')).toEqual({ creators: undefined })
  })
  it('reads the JSON search API', () => {
    const rows = parseGamerApi({
      data: {
        animeList: [
          { acgSn: 140913, animeSn: 113784, videoSn: 43025, title: '劇場版「進擊的巨人」完結篇 THE LAST ATTACK', cover: 'https://p2.bahamut.com.tw/B/ACG/c/13/0000140913.JPG', dateInfo: '年份：2024/11', totalEpisode: 1 },
        ],
      },
    })
    expect(rows).toEqual([
      {
        source: 'gamer',
        id: '113784',
        title: '劇場版「進擊的巨人」完結篇 THE LAST ATTACK',
        cover: 'https://p2.bahamut.com.tw/B/ACG/c/13/0000140913.JPG',
        type: 'anime',
        eps: 1,
        year: '2024',
        url: 'https://ani.gamer.com.tw/animeRef.php?sn=113784',
      },
    ])
  })
  it('treats an API error payload as no results and throws on an unexpected shape', () => {
    expect(parseGamerApi({ error: { code: 0, message: '請輸入搜尋字串' } })).toEqual([])
    expect(() => parseGamerApi({})).toThrow()
  })
  it('falls back to the search page HTML when the API fails', async () => {
    const html =
      "<div><a href='animeRef.php?sn=113826' class='theme-list-main' ><img data-src='https://p2.bahamut.com.tw/B/ACG/c/67/0000140667.JPG'><p class='theme-name'>Silent Witch 沉默魔女的祕密</p><p class='theme-time'>年份：2025/07</p><span class='theme-number'>\n共14集\n</span></a></div>"
    const fetchMock = vi.fn(async (url) => {
      if (String(url).includes('api.gamer.com.tw')) return new Response('bad gateway', { status: 502 })
      return new Response(html)
    })
    vi.stubGlobal('fetch', fetchMock)
    const { results, errors } = await search('Silent Witch', 'anime', ['gamer'])
    expect(errors).toEqual({})
    expect(results).toEqual([
      { source: 'gamer', id: '113826', title: 'Silent Witch 沉默魔女的祕密', cover: 'https://p2.bahamut.com.tw/B/ACG/c/67/0000140667.JPG', type: 'anime', eps: 14, year: '2025', url: 'https://ani.gamer.com.tw/animeRef.php?sn=113826' },
    ])
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
  it('does not fetch the HTML page when the API works', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ data: { animeList: [{ animeSn: 1, title: 'A' }] } })))
    vi.stubGlobal('fetch', fetchMock)
    const { results, errors } = await search('A', 'anime', ['gamer'])
    expect(errors).toEqual({})
    expect(results[0]).toMatchObject({ source: 'gamer', id: '1', title: 'A' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(String(fetchMock.mock.calls[0][0])).toContain('api.gamer.com.tw/anime/v1/search.php?kw=A')
  })
  it('reads director and studio from the video API', () => {
    expect(parseGamerVideo({ data: { anime: { director: '林祐一郎', maker: 'MAPPA', publisher: '木棉花' } } })).toEqual({
      creators: 'MAPPA',
      roles: { director: '林祐一郎', studio: 'MAPPA' },
    })
    expect(parseGamerVideo({ data: { anime: { director: '金崎貴臣' } } })).toEqual({ creators: '金崎貴臣', roles: { director: '金崎貴臣' } })
    expect(() => parseGamerVideo({ error: { message: 'x' } })).toThrow()
  })
  it('fetches detail via the video API, resolving videoSn from the 301 redirect', async () => {
    const fetchMock = vi.fn(async (url) => {
      const u = String(url)
      if (u.includes('animeRef.php')) return new Response(null, { status: 301, headers: { Location: 'animeVideo.php?sn=43025' } })
      if (u.includes('video.php?sn=43025')) {
        return new Response(JSON.stringify({ data: { anime: { title: 'x', director: '林祐一郎', maker: 'MAPPA', publisher: '木棉花' } } }))
      }
      throw new Error(`unexpected ${u}`)
    })
    vi.stubGlobal('fetch', fetchMock)
    await expect(detail('gamer', '113784', 'https://ani.gamer.com.tw/animeRef.php?sn=113784')).resolves.toEqual({
      creators: 'MAPPA',
      roles: { director: '林祐一郎', studio: 'MAPPA' },
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(String(fetchMock.mock.calls[0][0])).toContain('animeRef.php?sn=113784')
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ redirect: 'manual' })
    expect(String(fetchMock.mock.calls[1][0])).toContain('api.gamer.com.tw/mobile_app/anime/v3/video.php?sn=43025')
  })
  it('falls back to the HTML page when the video API fails', async () => {
    const li = (t, c) => `<li class="type"><span class="title">${t}</span><p class="content">${c}</p></li>`
    let refCalls = 0
    const fetchMock = vi.fn(async (url) => {
      const u = String(url)
      if (u.includes('animeRef.php')) {
        refCalls += 1
        if (refCalls === 1) return new Response(null, { status: 301, headers: { Location: 'animeVideo.php?sn=43025' } })
        return new Response(li('導演監督', '金崎貴臣') + li('製作廠商', 'Studio五組'))
      }
      if (u.includes('video.php')) return new Response('bad gateway', { status: 502 })
      throw new Error(`unexpected ${u}`)
    })
    vi.stubGlobal('fetch', fetchMock)
    await expect(detail('gamer', '113784', 'https://ani.gamer.com.tw/animeRef.php?sn=113784')).resolves.toEqual({
      creators: 'Studio五組',
      roles: { director: '金崎貴臣', studio: 'Studio五組' },
    })
    expect(refCalls).toBe(2)
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })
  it('falls back to the HTML page when there is no redirect to resolve videoSn', async () => {
    const li = (t, c) => `<li class="type"><span class="title">${t}</span><p class="content">${c}</p></li>`
    const fetchMock = vi.fn(async (url) => {
      const u = String(url)
      if (u.includes('animeRef.php')) return new Response(li('導演監督', '金崎貴臣'))
      throw new Error(`unexpected ${u}`)
    })
    vi.stubGlobal('fetch', fetchMock)
    await expect(detail('gamer', '113784', 'https://ani.gamer.com.tw/animeRef.php?sn=113784')).resolves.toEqual({
      creators: '金崎貴臣',
      roles: { director: '金崎貴臣' },
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})

describe('BOOK☆WALKER', () => {
  it('reads a result card', () => {
    const html = `<div class="bookitem"><a href="https://www.bookwalker.com.tw/product/140166" title="x"><div class="bookcover"><img data-src="https://taiwan-image.bookwalker.com.tw/product/140166/140166_4.jpg" class="a"></div><h4 class="bookname" >Silent Witch (1) 沉默魔女的祕密</h4>
            <h5 class="booknamesub" >
                依空まつり/藤実なんな
            </h5></a></div>`
    expect(parseBookWalker(html)).toEqual([
      { source: 'bookwalker', id: '140166', title: 'Silent Witch (1) 沉默魔女的祕密', cover: 'https://taiwan-image.bookwalker.com.tw/product/140166/140166_4.jpg', creators: '依空まつり、藤実なんな', type: 'book', url: 'https://www.bookwalker.com.tw/product/140166' },
    ])
  })
  it('reads the JSON search API', () => {
    const rows = parseBookWalkerApi({
      status: true,
      data: [
        { product_id: 309591, product_name: '魔法★探險家 (10)', restricted_status: 2, source: { authors_name: '入栖,神奈月昇', author_name_ary: ['入栖', '神奈月昇'] } },
        { product_id: 309588, product_name: '安心國小13：老師不公平', source: { authors_name: '岑澎維' } },
        { product_id: 309584, product_name: '高嶺之花也有慾望', restricted_status: 1, source: { author_name_ary: ['蟹宇まい'] } },
        { product_id: 0, product_name: 'skip me' },
      ],
    })
    expect(rows).toEqual([
      { source: 'bookwalker', id: '309591', title: '魔法★探險家 (10)', cover: 'https://taiwan-image.bookwalker.com.tw/product/309591/309591_1.jpg', creators: '入栖、神奈月昇', type: 'book', url: 'https://www.bookwalker.com.tw/product/309591' },
      { source: 'bookwalker', id: '309588', title: '安心國小13：老師不公平', cover: 'https://taiwan-image.bookwalker.com.tw/product/309588/309588_1.jpg', creators: '岑澎維', type: 'book', url: 'https://www.bookwalker.com.tw/product/309588' },
      { source: 'bookwalker', id: '309584', title: '高嶺之花也有慾望', cover: 'https://taiwan-image.bookwalker.com.tw/product/309584/309584_1_mask.jpg', creators: '蟹宇まい', type: 'book', url: 'https://www.bookwalker.com.tw/product/309584' },
    ])
  })
  it('throws on an unexpected API shape so the HTML fallback runs, and accepts an empty list', () => {
    expect(() => parseBookWalkerApi({ status: false })).toThrow()
    expect(parseBookWalkerApi({ status: true, data: [] })).toEqual([])
  })
  it('falls back to the search page HTML when the API fails', async () => {
    const html = `<div class="bookitem"><a href="https://www.bookwalker.com.tw/product/140166"><div class="bookcover"><img data-src="https://taiwan-image.bookwalker.com.tw/product/140166/140166_4.jpg"></div><h4 class="bookname" >Silent Witch (1) 沉默魔女的祕密</h4>
            <h5 class="booknamesub" >依空まつり/藤実なんな</h5></a></div>`
    const fetchMock = vi.fn(async (url) => {
      if (String(url).includes('/api/search')) return new Response('bad gateway', { status: 502 })
      return new Response(html)
    })
    vi.stubGlobal('fetch', fetchMock)
    const { results, errors } = await search('Silent Witch', 'book', ['bookwalker'])
    expect(errors).toEqual({})
    expect(results[0]).toMatchObject({ source: 'bookwalker', id: '140166', title: 'Silent Witch (1) 沉默魔女的祕密', creators: '依空まつり、藤実なんな' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
  it('does not fetch the HTML page when the API works', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ status: true, data: [{ product_id: 42, product_name: 'T', source: { author_name_ary: ['A'] } }] })))
    vi.stubGlobal('fetch', fetchMock)
    const { results, errors } = await search('T', 'book', ['bookwalker'])
    expect(errors).toEqual({})
    expect(results[0]).toMatchObject({ source: 'bookwalker', id: '42', title: 'T', creators: 'A' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(String(fetchMock.mock.calls[0][0])).toContain('/api/search?w=T')
  })
})

describe('金石堂', () => {
  it('keeps Chinese/e-books and excludes merchandise cards', () => {
    const html = `<div class="division1">
      <div class="coverbox"><img src="http://assets.kingstone.com.tw/novel.jpg"></div>
      <div class="classbox"><span class="book">中文書</span></div>
      <h3 class="pdnamebox"><a href="/basic/2018612690128/?lid=search">Silent Witch（１０）沉默魔女的祕密</a></h3>
      <div class="basic2box"><span class="author"><b><a>依空まつり</a></b>&nbsp;著</span><span class="publish"><b><a>台灣角川</a></b>&nbsp;出版</span></div>
    </div>
    <div class="division1">
      <div class="coverbox"><img src="https://assets.kingstone.com.tw/bag.jpg"></div>
      <div class="classbox"><span class="stationery">文具</span></div>
      <h3 class="pdnamebox"><a href="/basic/2007031318751/">Silent Witch-L夾</a></h3>
    </div>`
    expect(parseKingstone(html, 'novel')).toEqual([
      {
        source: 'kingstone',
        id: '2018612690128',
        title: 'Silent Witch（１０）沉默魔女的祕密',
        cover: 'https://assets.kingstone.com.tw/novel.jpg',
        creators: '依空まつり',
        roles: { author: '依空まつり', publisher: '台灣角川' },
        type: 'novel',
        url: 'https://www.kingstone.com.tw/basic/2018612690128/',
      },
    ])
    expect(parseKingstone(html, 'manga')[0].type).toBe('manga')
  })
})
