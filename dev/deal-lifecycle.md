# Жизнь сделки

## Статусы

```
created → requested → accepted → funded → in_progress → submitted → releasing → completed
   ▲          │           │                    │  ▲          │
   └─decline──┘           └─ cancel / 12 ч ─► cancelled      ├─ revision (≤ 2) ─► in_progress
                                                │            └─ 7 дней молчания ─► releasing
                      refund_requested ◄────────┘ (срок вышел, "Вернуть деньги", 48 ч)
            funded / in_progress / submitted ── dispute ──► disputed ──► releasing | refunding
            refunding → refunded
```

| Статус | Смысл | Кто ставит |
|---|---|---|
| `created` | создана, ждёт отклика | - |
| `requested` | приглашённый откликнулся, ждёт подтверждения создателя | сторона |
| `accepted` | подтверждено, сейф создаётся / ждёт депозит (12 ч) | сторона |
| `funded` | **деньги в сейфе** (24 ч на "Приступить") | **только система**, по чтению сейфа |
| `in_progress` | исполнитель работает | сторона |
| `refund_requested` | заказчик потребовал возврат после срока, 48 ч на ответ | сторона |
| `submitted` | работа сдана, 7 дней на проверку | сторона |
| `disputed` | спор, решает арбитр | сторона |
| `releasing` / `refunding` | поручение выплаты / возврата в работе | сторона, арбитр или система |
| `completed` / `refunded` | сейф выплатил / вернул | **только система** |
| `cancelled` | отменена до депозита | сторона или система |

## Действия

Все правила - словарь `TRANSITIONS` в `amber-api/app/main.py`: из каких статусов, какая роль, в какой статус, кого уведомить, ключ текста бота. Единый эндпоинт: `POST /api/deals/{id}/{action}`. Коды ответов: 403 - не та роль, 409 - недопустимый статус, 400 - не хватает данных.

| Действие | Кто | Из | В |
|---|---|---|---|
| `request` | приглашённый | created | requested (адресная - сразу accepted) |
| `accept` / `decline` | создатель | requested | accepted / created |
| `cancel` | создатель | created, requested, accepted | cancelled |
| `reject` | адресат адресной сделки | created | cancelled |
| `cancel_order` | клиент заказа по услуге | requested | cancelled |
| `start` | исполнитель | funded | in_progress |
| `submit` | исполнитель | in_progress, refund_requested | submitted |
| `approve` | заказчик | submitted | releasing |
| `revision` | заказчик | submitted | in_progress |
| `extend`, `approve_extension`, `decline_extension` | заказчик | funded, in_progress (+ refund_requested для `extend`) | - |
| `request_extension` | исполнитель | funded, in_progress | - |
| `withdraw` | исполнитель | funded, in_progress, refund_requested | refunding |
| `refund_not_started` | заказчик | funded, после 24 ч | refunding |
| `request_refund` | заказчик | funded, in_progress, после срока | refund_requested |
| `accept_refund` / `object` | исполнитель | refund_requested | refunding / disputed |
| `dispute` | любая сторона | funded, in_progress, submitted | disputed |
| `statement` | любая сторона | disputed | - |
| `take_case`, `assign_case`, `ask_question`, `extend_review` | арбитр | disputed | - |
| `resolve_release` / `resolve_refund` | арбитр дела | disputed | releasing / refunding |

### Создатель и приглашённый

До депозита роли - "создатель" и "приглашённый" (GROW-01). Создал заказчик - откликается исполнитель; создал исполнитель ("счёт") - откликается заказчик. `deal_action` переводит их в customer/executor по `deals.created_by`. Сторона сделки **всегда** получает роль customer/executor, даже если она арбитр, - поэтому решить свою сделку невозможно.

### Виды сделок

- **Обычная / "счёт"** - `created_by = customer | executor`.
- **Адресная** - `deals.addressed = true`; приглашённый известен заранее (личная ссылка `startapp=invite_<код>`), его отклик сразу даёт `accepted`.
- **Заказ по услуге** - `deals.service_id`; сделка создаётся сразу в `requested` (клиент - заказчик), отклонённый заказ закрывается.

## Таймеры

Цикл таймаутов в веб-API (раз в минуту): истёк депозит → `cancelled` (+ `Cancel` сейфа); напоминания о сроке работы, о "Приступить", о приёмке; 7 дней после сдачи → автоприёмка; 48 ч на "Вернуть деньги" → возврат; сроки рассмотрения спора. Каждая операция заново блокирует сделку и перепроверяет условие. После простоя сервера отправляется только самое свежее положенное напоминание.

В dev есть "машина времени" (`POST /api/dev/deals/{id}/shift`) - сдвигает сроки сделки назад.

## Условия и отпечаток

Условия (название, описание, критерии, бланк сдачи, суммы, срок, файлы…) **неизменяемы**: эндпоинта редактирования нет намеренно. При создании считается **отпечаток** `terms_hash` = SHA-256 канонического JSON условий (`amber-api/app/terms.py`):

- `request` и `accept` требуют в теле `{"terms_hash": "…"}` - то, что показали человеку; нет → 400 `terms_consent_required`, не совпал → 409 `terms_mismatch`; отпечаток пишется в журнал;
- отпечаток записывается в сейф (`termsHash`) - изменить условия задним числом не может никто, включая платформу.

::: danger Формат меняется только новой версией
Канонический JSON нельзя менять "на месте" - старые отпечатки перестанут сходиться. Любое изменение - новый `TERMS_FORMAT_VERSION`; у сделки хранится `terms_version`, старые сделки считаются по своему формату. Текущая версия - **7** (v2 - бланк сдачи, v3 - создатель, v4 - PDF, v5 - комиссия сверху, v6 - описание заказа, v7 - PDF клиента). Тесты фиксируют старые форматы буквально.
:::

Ссылки в названии, описании и критериях запрещены (`amber-api/app/links.py`, `amber-app/app/lib/links.js` - одно правило): содержимое по ссылке можно подменить. Подробное ТЗ - PDF: файл хранится в Telegram (бот отправляет его в закрытый канал, храним `file_id`), а {имя, размер, SHA-256} входят в условия.

## Журнал

`deal_events` - только дописывается: `actor_id`, `actor_role` (customer / executor / system / arbiter), `action`, `from_status`, `to_status`, `details`. Наружу отдаются только ключи из `PUBLIC_EVENT_DETAILS`. Имена бывших участников и арбитров скрыты от сторон.

## Деньги в базе

Суммы - только целые минимальные единицы (у USDT 6 знаков), без float. Расчёт - одно место, `amber-api/app/money.py`: `deal_money(deal)` → (депозит, комиссия, выплата). `deals.amount` - **депозит** (столько в сейфе), `deals.fee_amount` - точная комиссия (модель "сверху", контракт 0.3.0); у старых сделок `fee_amount = NULL` и комиссия считается из суммы по `fee_bps`.
