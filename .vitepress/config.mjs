// AmberShell documentation site (VitePress). Two languages: Russian at the root, English under /en/.
// Sections: "Users" (guide/) and "Developers" (dev/). Staff and owner instructions are NOT here:
// they are private and are not part of the public repositories.
// DOCS_BASE - the site path on the host (e.g. /docs/ for a GitHub Pages project); the root by default.
import { defineConfig } from 'vitepress';

const base = process.env.DOCS_BASE || '/';

function guideSidebar(prefix, t) {
    return [
        {
            text: t.start,
            items: [
                { text: t.what, link: `${prefix}/guide/` },
                { text: t.quick, link: `${prefix}/guide/quick-start` },
                { text: t.types, link: `${prefix}/guide/deal-types` },
            ],
        },
        {
            text: t.roles,
            items: [
                { text: t.customer, link: `${prefix}/guide/customer` },
                { text: t.executor, link: `${prefix}/guide/executor` },
            ],
        },
        {
            text: t.rules,
            items: [
                { text: t.money, link: `${prefix}/guide/money` },
                { text: t.deadlines, link: `${prefix}/guide/deadlines` },
                { text: t.disputes, link: `${prefix}/guide/disputes` },
                { text: t.wallet, link: `${prefix}/guide/wallet` },
                { text: t.passport, link: `${prefix}/guide/passport` },
            ],
        },
        {
            text: t.safetyGroup,
            items: [
                { text: t.safety, link: `${prefix}/guide/safety` },
                { text: t.emergency, link: `${prefix}/guide/emergency` },
                { text: t.prohibited, link: `${prefix}/guide/prohibited` },
                { text: t.faq, link: `${prefix}/guide/faq` },
            ],
        },
    ];
}

function devSidebar(prefix, t) {
    return [
        {
            text: t.devStart,
            items: [
                { text: t.overview, link: `${prefix}/dev/` },
                { text: t.architecture, link: `${prefix}/dev/architecture` },
                { text: t.trust, link: `${prefix}/dev/trust-model` },
            ],
        },
        {
            text: t.devCore,
            items: [
                { text: t.lifecycle, link: `${prefix}/dev/deal-lifecycle` },
                { text: t.contract, link: `${prefix}/dev/contract` },
                { text: t.chain, link: `${prefix}/dev/chain` },
                { text: t.deposit, link: `${prefix}/dev/deposit` },
                { text: t.protections, link: `${prefix}/dev/protections` },
            ],
        },
        {
            text: t.devParts,
            items: [
                { text: t.backend, link: `${prefix}/dev/backend` },
                { text: t.keyFunctions, link: `${prefix}/dev/key-functions` },
                { text: t.frontend, link: `${prefix}/dev/frontend` },
            ],
        },
        {
            text: t.devOps,
            items: [
                { text: t.environments, link: `${prefix}/dev/environments` },
                { text: t.commands, link: `${prefix}/dev/commands` },
            ],
        },
    ];
}

const RU = {
    start: 'Начало', what: 'Что такое AmberShell', quick: 'Быстрый старт', types: 'Виды сделок',
    roles: 'По ролям', customer: 'Заказчику', executor: 'Исполнителю',
    rules: 'Как всё устроено', money: 'Деньги и комиссия', deadlines: 'Сроки', disputes: 'Доработка и споры',
    wallet: 'Кошелёк и депозит', passport: 'Паспорт сделок',
    safetyGroup: 'Безопасность', safety: 'Как не попасться мошенникам', emergency: 'Если AmberShell пропал',
    prohibited: 'Запрещённые сделки', faq: 'Вопросы и ответы',
    devStart: 'Введение', overview: 'Обзор', architecture: 'Архитектура', trust: 'Модель доверия',
    devCore: 'Как работают деньги', lifecycle: 'Жизнь сделки', contract: 'Смарт-контракт',
    chain: 'Поручения, воркер, наблюдатель', deposit: 'Кошельки и депозит', protections: 'Защиты',
    devParts: 'Части системы', backend: 'Бэкенд', keyFunctions: 'Ключевые функции бэкенда', frontend: 'Фронт (Mini App)',
    devOps: 'Работа с проектом', environments: 'Окружения и выкатка', commands: 'Команды',
};
const EN = {
    start: 'Getting started', what: 'What is AmberShell', quick: 'Quick start', types: 'Kinds of deals',
    roles: 'By role', customer: 'For customers', executor: 'For executors',
    rules: 'How it works', money: 'Money and fees', deadlines: 'Deadlines', disputes: 'Revisions and disputes',
    wallet: 'Wallet and deposit', passport: 'Deal passport',
    safetyGroup: 'Safety', safety: 'Avoiding scams', emergency: 'If AmberShell disappears',
    prohibited: 'Prohibited deals', faq: 'FAQ',
    devStart: 'Introduction', overview: 'Overview', architecture: 'Architecture', trust: 'Trust model',
    devCore: 'How the money works', lifecycle: 'Deal lifecycle', contract: 'Smart contract',
    chain: 'Tasks, worker, watcher', deposit: 'Wallets and deposit', protections: 'Protections',
    devParts: 'System parts', backend: 'Backend', keyFunctions: 'Key backend functions', frontend: 'Frontend (Mini App)',
    devOps: 'Working on the project', environments: 'Environments and deployment', commands: 'Commands',
};

export default defineConfig({
    base,
    title: 'AmberShell',
    cleanUrls: true,
    lastUpdated: false,
    head: [
        ['link', { rel: 'icon', href: `${base}favicon.ico` }],
        ['meta', { name: 'theme-color', content: '#FFAE00' }],
    ],
    locales: {
        root: {
            label: 'Русский',
            lang: 'ru-RU',
            description: 'Безопасные сделки в USDT внутри Telegram',
            themeConfig: {
                nav: [
                    { text: 'Пользователям', link: '/guide/', activeMatch: '/guide/' },
                    { text: 'Разработчикам', link: '/dev/', activeMatch: '/dev/' },
                ],
                sidebar: { '/guide/': guideSidebar('', RU), '/dev/': devSidebar('', RU) },
                outline: { label: 'На этой странице', level: [2, 3] },
                docFooter: { prev: 'Назад', next: 'Дальше' },
                darkModeSwitchLabel: 'Тема',
                lightModeSwitchTitle: 'Светлая тема',
                darkModeSwitchTitle: 'Тёмная тема',
                sidebarMenuLabel: 'Меню',
                returnToTopLabel: 'Наверх',
                langMenuLabel: 'Язык',
                notFound: { title: 'Страница не найдена', quote: 'Такой страницы нет.', linkText: 'На главную' },
            },
        },
        en: {
            label: 'English',
            lang: 'en-GB',
            link: '/en/',
            description: 'Safe USDT deals inside Telegram',
            themeConfig: {
                nav: [
                    { text: 'Users', link: '/en/guide/', activeMatch: '/en/guide/' },
                    { text: 'Developers', link: '/en/dev/', activeMatch: '/en/dev/' },
                ],
                sidebar: { '/en/guide/': guideSidebar('/en', EN), '/en/dev/': devSidebar('/en', EN) },
                outline: { label: 'On this page', level: [2, 3] },
            },
        },
    },
    themeConfig: {
        logo: '/logo.svg',
        siteTitle: 'AmberShell',
        search: {
            provider: 'local',
            options: {
                locales: {
                    root: {
                        translations: {
                            button: { buttonText: 'Поиск', buttonAriaLabel: 'Поиск' },
                            modal: {
                                noResultsText: 'Ничего не найдено',
                                resetButtonTitle: 'Сбросить',
                                footer: { selectText: 'выбрать', navigateText: 'перейти', closeText: 'закрыть' },
                            },
                        },
                    },
                },
            },
        },
    },
});
