// GURPS 4e: фасад движка (разбивка 17.12.2026). Модули берут GURPS4 отсюда и получают полный объект:
// gurps-core.js — расчеты (атрибуты, черты, навыки, урон, защиты по частям тела, мастер), gurps-sys.js — общий интерфейс
// систем (полоски токена, деньги, «взять», переносы данных АвПП, быстрый лист), gurps-items.js — предметы, кукла, классы.
// Части дописывают методы объекту GURPS4 и импортируют только gurps-core.js. Остальные части (gurps-gcs, gurps-rules…)
// по-прежнему импортируют этот фасад и подключаются из systems.js.
// VTT Workshop © Sardor Isakhodjaev
import { GURPS4 } from './gurps-core.js';
import './gurps-sys.js';
import './gurps-items.js';
export { GURPS4 };
