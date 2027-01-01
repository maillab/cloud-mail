import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const requireVue = createRequire(new URL('../mail-vue/package.json', import.meta.url))
// Load both TypeScript applications in one module graph so Hono and t share request context.
const {createServer} = await import(requireVue.resolve('vite'))
const vite = await createServer({
    root: fileURLToPath(new URL('../', import.meta.url)),
    configFile: false,
    server: {middlewareMode: true, ws: false, watch: null},
    optimizeDeps: {noDiscovery: true},
})
test.after(() => vite.close())
const {default: frontend} = await vite.ssrLoadModule('/mail-vue/src/i18n/index.ts')
const {detectLocale, dayjsLocales, editorLanguages, htmlLanguages} = await vite.ssrLoadModule('/mail-vue/src/i18n/locale.ts')
const {useSettingStore} = await vite.ssrLoadModule('/mail-vue/src/store/setting.ts')
const {default: backend, t} = await vite.ssrLoadModule('/mail-worker/src/i18n/i18n.ts')
const {resolveLanguage} = await vite.ssrLoadModule('/mail-worker/src/i18n/language.ts')
const {default: backendApp} = await vite.ssrLoadModule('/mail-worker/src/hono/hono.ts')
const {default: BizError} = await vite.ssrLoadModule('/mail-worker/src/error/biz-error.ts')
const {zh, 'zh-TW': zhTW, en} = frontend.global.messages.value
const backendZh = backend.getResourceBundle('zh', 'translation')
const backendZhTW = backend.getResourceBundle('zh-TW', 'translation')
const backendEn = backend.getResourceBundle('en', 'translation')
const {createPinia} = requireVue('pinia')
const {createPersistedState} = requireVue('pinia-plugin-persistedstate')
const {createApp, nextTick} = requireVue('vue')

function leaves(value, prefix = '') {
    return Object.fromEntries(Object.entries(value).flatMap(([key, entry]) => {
        const name = prefix + key
        return typeof entry === 'object' ? Object.entries(leaves(entry, name + '.')) : [[name, entry]]
    }))
}

function assertCompatible(original, translated, allowEmpty = false) {
    const before = leaves(original)
    const after = leaves(translated)
    assert.deepEqual(Object.keys(after).sort(), Object.keys(before).sort())
    for (const [key, value] of Object.entries(before)) {
        assert.equal(typeof after[key], 'string', key)
        if (!allowEmpty) assert.ok(after[key].length, key)
        const placeholders = text => (text.match(/\{\{?\s*\w+\s*\}?\}/g) || []).sort()
        assert.deepEqual(placeholders(after[key]), placeholders(value), key)
    }
}

test('all three languages preserve dictionary keys and interpolation parameters', () => {
    assertCompatible(zh, zhTW)
    assertCompatible(zh, en, true)
    assertCompatible(backendZh, backendZhTW)
    assertCompatible(backendZh, backendEn)
    // Permission keys are database identifiers and must retain their original spelling.
    assert.equal(backendZhTW.perms['邮件发送'], '郵件傳送')
    assert.equal(backendZhTW.perms['权限控制'], '權限控制')
})

test('browser detection distinguishes Chinese regions and scripts', () => {
    for (const tag of ['zh-TW', 'zh-HK', 'zh-MO', 'zh-Hant', 'zh-Hant-HK', 'ZH_tw']) {
        assert.equal(detectLocale(tag), 'zh-TW', tag)
    }
    for (const tag of ['zh', 'zh-CN', 'zh-SG', 'zh-Hans', 'zh-Hans-TW']) {
        assert.equal(detectLocale(tag), 'zh', tag)
    }
    for (const tag of ['en', 'en-US', 'ja-JP', '']) assert.equal(detectLocale(tag), 'en', tag)
})

test('display language is detected on each load without reading or writing persisted settings', async () => {
    const calls = []
    const storage = {
        getItem(key) { calls.push(['read', key]); return '{"lang":"zh-TW"}' },
        setItem(key) { calls.push(['write', key]) },
    }
    function page() {
        const pinia = createPinia().use(createPersistedState({storage}))
        createApp({}).use(pinia)
        return useSettingStore(pinia)
    }
    const expected = detectLocale(navigator.language)
    const first = page()
    assert.equal(first.lang, expected)
    first.lang = expected === 'zh-TW' ? 'en' : 'zh-TW'
    await nextTick()
    assert.notEqual(first.lang, expected)
    assert.equal(page().lang, expected)
    assert.deepEqual(calls, [])
})

test('API language negotiation respects quality weights, aliases, and fallback', () => {
    for (const tag of ['zh-TW', 'zh-HK', 'zh-MO', 'zh-Hant', 'zh-Hant-TW']) {
        assert.equal(resolveLanguage(tag), 'zh-TW', tag)
    }
    assert.equal(resolveLanguage('en;q=0.5, zh-TW;q=0.9'), 'zh-TW')
    assert.equal(resolveLanguage('zh-TW;q=0, en-US;q=0.8'), 'en')
    assert.equal(resolveLanguage('zh-Hans-HK, en;q=0.5'), 'zh')
    assert.equal(resolveLanguage('fr-FR, en;q=0.8'), 'en')
    assert.equal(resolveLanguage('zh-TW;q=invalid, en;q=0.8'), 'en')
    assert.equal(resolveLanguage('zh-TW;q=2, en;q=0.8'), 'en')
    assert.equal(resolveLanguage(), 'en')
    assert.equal(resolveLanguage('*'), 'en')
    assert.equal(resolveLanguage('ja-JP'), 'en')
})

test('frontend language switching renders Traditional Chinese and preserves existing languages', () => {
    for (const [lang, login] of [['zh-TW', '登入'], ['zh', '登录'], ['en', 'Sign in']]) {
        frontend.global.locale.value = lang
        assert.equal(frontend.global.t('loginBtn'), login)
    }
    frontend.global.locale.value = 'zh-TW'
    assert.equal(frontend.global.t('minEmailPrefix', {msg: 6}), '信箱名至少6位')
    assert.equal(frontend.global.t('minutesAgo', {count: 3}), '3分鐘前')
    assert.equal(frontend.global.t('bindEmail'), '綁定')
})

test('API translations include Traditional Chinese errors, permissions, and interpolation', () => {
    for (const [header, expected] of [['zh-TW', '密碼輸入錯誤'], ['zh-CN', '密码输入错误'], ['en', 'Incorrect password']]) {
        assert.equal(backend.getFixedT(resolveLanguage(header))('IncorrectPwd'), expected)
    }
    const translate = backend.getFixedT(resolveLanguage('zh-Hant'))
    assert.equal(translate('minEmailPrefix', {msg: 6}), '信箱名至少6位')
    assert.equal(translate('oauthEmailAlreadyBound'), '使用者已綁定信箱')
    assert.equal(translate('kvNotBound'), '未綁定 KV 命名空間')
    assert.equal(translate('perms.邮件发送'), '郵件傳送')
})

test('Traditional Chinese includes the latest folder, search, send and verification messages', () => {
    frontend.global.locale.value = 'zh-TW'
    assert.equal(frontend.global.t('preferredLanguage'), '顯示語言')
    assert.equal(frontend.global.t('trashCleanupHint', {days: 3}), '3 天後自動清理')
    assert.equal(frontend.global.t('deleteFolderConfirm', {name: '工作'}), '確定要刪除資料夾「工作」嗎？郵件仍會保留。')
    assert.equal(frontend.global.t('searchMailBy', {field: '主旨'}), '依主旨搜尋郵件')
    assert.equal(frontend.global.t('partialSendMsg', {count: 12, failed: 3}), '已傳送 12 封，失敗 3 封')
    assert.equal(frontend.global.t('verifyModuleFailed', {action: '登入'}), '人機驗證載入失敗，請點選「登入」重試')
    const t = backend.getFixedT('zh-TW')
    assert.equal(t('perms.文件夹添加'), '新增資料夾')
    assert.equal(t('folderMissing'), '找不到資料夾')
    assert.equal(t('mailNotFound'), '郵件不存在或已刪除')
    assert.equal(t('invalidTrashCleanDays'), '垃圾桶保留天數必須是 0 到 3650 之間的整數')
})

backendApp.get('/__business_test', async () => {
    await Promise.resolve()
    throw new BizError(t('minEmailPrefix', {msg: 6}), 400)
})
backendApp.get('/__plain_error', () => { throw new BizError('Provider error', 403) })
backendApp.get('/__locale_test', c => c.json({message: t('IncorrectPwd')}))
backendApp.get('/__error_test', () => {
    throw new Error("Cannot read properties of undefined (reading 'get')")
})

test('concurrent requests do not retain or share a language', async context => {
    const originalLanguage = backend.language
    const log = context.mock.method(console, 'log', () => {})
    const requests = ['zh-TW', 'zh', 'en', 'zh-HK'].map(language =>
        backendApp.request('/__business_test', {headers: {'accept-language': language}}).then(r => r.json()))
    const results = await Promise.all(requests)
    assert.deepEqual(results.map(r => r.message), ['信箱名至少6位', '邮箱名至少6位', 'Email must be at least 6 characters', '信箱名至少6位'])
    assert.ok(results.every(r => r.code === 400))
    assert.equal(backend.language, originalLanguage)
    assert.equal(t('minEmailPrefix', {msg: 6}), 'Email must be at least 6 characters')
    assert.equal(log.mock.calls.length, requests.length)
    const plain = await backendApp.request('/__plain_error', {headers: {'accept-language': 'zh-TW'}})
    assert.deepEqual(await plain.json(), {message: 'Provider error', code: 403})
})

test('API translations and global errors honor Accept-Language on real requests', async context => {
    for (const [language, expected] of [['zh-TW', '密碼輸入錯誤'], ['zh-Hant', '密碼輸入錯誤'], ['zh', '密码输入错误'], ['en', 'Incorrect password']]) {
        const response = await backendApp.request('/__locale_test', {headers: {'accept-language': language}})
        assert.equal(response.status, 200)
        assert.equal((await response.json()).message, expected)
    }
    const fallback = await backendApp.request('/__locale_test')
    assert.equal((await fallback.json()).message, 'Incorrect password')
    const log = context.mock.method(console, 'error', () => {})
    const response = await backendApp.request('/__error_test', {headers: {'accept-language': 'zh-TW'}})
    const body = await response.json()
    assert.equal(body.code, 502)
    assert.equal(body.message, '未綁定 KV 命名空間')
    assert.equal(log.mock.calls[0].arguments[0].path, '/__error_test')
    const english = await backendApp.request('/__error_test', {headers: {'accept-language': 'en'}})
    assert.equal((await english.json()).message, 'KV namespace is not bound')
})

test('component, date, document, and editor locale identifiers map to shipped language packs', () => {
    assert.deepEqual(dayjsLocales, {zh: 'zh-cn', 'zh-TW': 'zh-tw', en: 'en'})
    assert.deepEqual(editorLanguages, {zh: 'zh_CN', 'zh-TW': 'zh_TW', en: 'en'})
    assert.equal(htmlLanguages['zh-TW'], 'zh-Hant')
    const packs = {}
    for (const lang of ['zh_CN', 'zh_TW']) {
        const source = fs.readFileSync(new URL(`../mail-vue/public/tinymce/langs/${lang}.js`, import.meta.url), 'utf8')
        vm.runInNewContext(source, {tinymce: {addI18n: (locale, messages) => {packs[locale] = messages}}})
    }
    assert.equal(packs.zh_TW.Cancel, '取消')
    assert.ok(packs.zh_TW.Redo)
    assert.ok(packs.zh_CN.Redo)
})
