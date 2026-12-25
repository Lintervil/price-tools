// ==UserScript==
// @name         ASKO: сверка характеристик (russia ↔ official)
// @namespace    asko-russia.spec-checker
// @version      2.10.1
// @description  v2.10.1: Исправлены сопоставления мощности 400 Вт, верхней границы температуры, числа ящиков морозилки и выдвижного деревянного подноса. v2.9.6: Исправлены составные поля предупреждений/контейнеров, числовые параметры и характеристики вакууматора/подогревателя. v2.9.2: Добавлен прямой адрес карточки OCSM8478GG, если поиск ASKO не выдаёт модель. v2.9.1: Исправлено сопоставление освещения духовки: «2 галогенных» распознаётся как двойная галогенная подсветка. v2.9.0: ВОССТАНОВЛЕНО сопоставление программ духовки/стирки/сушки по спискам оф. (токены + точные алиасы), нейтральный статус «нет на оф, не нашёл» вместо красного, подсветка совпавшего пункта списка в попапе. Сохранены правки 2.8.0: пар/накипь/телескопы/освещение духовки. Навигация по моделям и характеристикам, сворачивание отчёта.
// @author       internal
// @match        https://asko-russia.ru/*
// @match        https://www.asko-russia.ru/*
// @match        https://ru.asko.com/*
// @match        https://www.ru.asko.com/*
// @connect      ru.asko.com
// @connect      www.ru.asko.com
// @grant        GM_xmlhttpRequest
// @grant        GM_addStyle
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_registerMenuCommand
// @grant        GM_setClipboard
// @run-at       document-idle
// ==/UserScript==
(function () {
'use strict';
const SCRIPT_VERSION = '2.10.1';
const OFFICIAL_ORIGIN = 'https://ru.asko.com';
const GM_FETCH_TIMEOUT = 12000;
const OVERALL_TIMEOUT = 45000;
const WATCHDOG_MS = OVERALL_TIMEOUT + 20000;
const MAX_CANDIDATE_CHECKS = 3;
const DIM_TOL_CM = 0.35;

const F = (id, ours, off) => ({ id, namesOurs: ours, namesOff: off || ours });
const SPEC_FIELDS = [
F('type', ['Тип', 'Тип товара'], ['Тип', 'Категория', 'Тип загрузки', 'Тип духовки']),
F('width', ['Ширина, см', 'Ширина'], ['Ширина, мм', 'Ширина, см', 'Ширина']),
F('height', ['Высота, см', 'Высота'], ['Высота, мм', 'Высота, см', 'Высота']),
F('depth', ['Глубина, см', 'Глубина'], ['Глубина, мм', 'Глубина, см', 'Глубина']),
F('niche', ['Размеры ниши, см', 'Габариты ниши для встраивания (Ш х Г), см'], ['Размеры ниши, см']),
F('mount', ['Особенности монтажа'], ['Тип установки варочной панели', 'Особенности монтажа']),
F('collection', ['Серия', 'Дизайн-линия', 'Серия/дизайн-линия'], ['Серия', 'Дизайн-линия', 'Коллекция']),
F('install', ['Установка', 'Тип установки'], ['Установка', 'Тип установки', 'Способ установки']),
F('color', ['Цвет'], ['Цвет', 'Цвет корпуса', 'Цвет прибора']),
F('country', ['Страна производства', 'Страна'], ['Страна производства', 'Страна']),
F('warranty', ['Гарантия', 'Гарантия, мес', 'Гарантийный срок'], ['Гарантия', 'Гарантийный срок']),
F('sku', ['Артикул', 'Код товара', 'Модель'], ['Артикул', 'Номер модели', 'Model number']),
F('ean', ['Штрихкод', 'EAN'], ['ЕАN-код']),
F('voltage', ['Напряжение, В'], ['Напряжение', 'Напряжение (В)']),
F('freq', ['Частота, Гц'], ['Частота']),
F('weight_net', ['Вес, кг', 'Вес нетто, кг'], ['Вес нетто']),
F('weight_gross', ['Вес в упаковке, кг', 'Вес брутто, кг'], ['Вес брутто']),
F('pack_h', ['Высота упаковки, см'], ['Высота упаковки']),
F('pack_w', ['Ширина упаковки, см'], ['Ширина упаковки']),
F('pack_d', ['Глубина упаковки, см'], ['Глубина упаковки']),
F('cord', ['Длина кабеля, м', 'Длина кабеля, см', 'Длина присоединительного кабеля, см'], ['Длина присоединительного кабеля']),
F('control_type', ['Тип управления', 'Управление', 'Элементы управления'], ['Управление', 'Панель управления', 'Тип управления', 'Дисплей']),
F('switches', ['Переключатели'], ['Панель управления', 'Переключатели']),
F('display', ['Дисплей', 'Тип дисплея'], ['Дисплей', 'Тип дисплея']),
F('timer', ['Таймер'], ['Таймер']),
F('child_lock', ['Блокировка от детей', 'Защита от детей', 'Блокировка от детей (KidSafe™)'], ['Блокировка от детей', 'Защита от детей', 'Безопасность детей', 'Блокировка панели управления']),
F('power_conn', ['Мощность подключения, Вт', 'Мощность подключения, кВт', 'Мощность подключения', 'Мощность, Вт'], ['Мощность подключения']),
F('energy_class', ['Класс энергопотребления'], ['Класс энергопотребления', 'Класс энергоэффективности']),
F('noise', ['Уровень шума, дБ', 'Максимальный уровень шума, дБ', 'Уровень шума при стирке, дБ', 'Уровень шума при отжиме, дБ'], ['Уровень шума, дБ', 'Уровень шума, дБ(А)']),
F('material', ['Материал', 'Материал корпуса', 'Материал прибора'], ['Материал', 'Материал прибора', 'Материал корпуса']),
F('hob_zones', ['Количество конфорок'], ['Количество зон приготовления', 'Количество конфорок']),
F('hob_total_power', ['Общая мощность конфорок, кВт'], ['Общая мощность конфорок, кВт']),
F('hob_center_power', ['Центральная, кВт'], ['Мощность центральной зоны', 'Максимальная мощность центральной зоны']),
F('zone_center_cm', ['Центральная, см'], ['Размеры центральной зоны']),
F('hob_expand', ['Зоны расширения'], ['Зоны расширения']),
F('hob_material', ['Материал панели'], ['Материал варочной панели', 'Материал панели']),
F('design_edges', ['Окантовка'], ['Края', 'Окантовка', 'Дизайн рамки']),
F('hob_grates', ['Материал решеток'], ['Материал кольца для вока', 'Материал решеток']),
F('wok', ['Конфорка повышенной мощности', 'Конфорка WOK'], ['Конфорка повышенной мощности']),
F('booster', ['Усиление мощности (Booster)', 'Функция Booster'], ['Функция Booster', 'Booster']),
F('bridge', ['Объединение конфорок (Bridge)', 'Функция Bridge'], ['Объединение конфорок (Bridge)']),
F('heat_residual', ['Индикация остаточного тепла'], ['Индикатор остаточного тепла для каждой конфорки', 'Индикация остаточного тепла']),
F('stop_go', ['Функция паузы (Stop&Go)', 'Пауза Stop&Go'], ['Функция паузы (Stop&Go)', 'Stop&Go']),
F('overheat', ['Отключение при перегреве'], ['Отключение при перегреве']),
F('pan_detect', ['Функция распознавания посуды'], ['Функция распознавания посуды']),
F('power_steps', ['Количество ступеней регулировки мощности'], ['Количество ступеней регулировки мощности']),
F('ignition', ['Электроподжиг'], ['Электроподжиг']),
F('gas_control', ['Газ-контроль'], ['Газ-контроль']),
F('gas_type', ['Тип / давление газа'], ['Тип / давление газа']),
F('burner_fl', ['Передняя левая, кВт', 'Ближняя левая, кВт'], ['Передняя левая, кВт']),
F('burner_fr', ['Передняя правая, кВт', 'Ближняя правая, кВт'], ['Передняя правая, кВт']),
F('burner_rl', ['Задняя левая, кВт', 'Дальняя левая, кВт'], ['Задняя левая, кВт']),
F('burner_rr', ['Задняя правая, кВт', 'Дальняя правая, кВт'], ['Задняя правая, кВт']),
F('burner_left', ['Левая, кВт'], ['Левая, кВт']),
F('zone_fl_cm', ['Передняя левая, см', 'Ближняя левая, см'], ['Передняя левая, см']),
F('zone_fr_cm', ['Передняя правая, см', 'Ближняя правая, см'], ['Передняя правая, см']),
F('zone_rl_cm', ['Задняя левая, см', 'Дальняя левая, см'], ['Задняя левая, см']),
F('zone_rr_cm', ['Задняя правая, см', 'Дальняя правая, см'], ['Задняя правая, см']),
F('zone_left_cm', ['Левая, см'], ['Левая, см']),
F('hood_speeds', ['Количество скоростей'], ['Количество скоростей']),
F('hood_boost', ['Функция интенсивной вентиляции (Boost+)', 'Функция бустера'], ['Функция бустера', 'Booster']),
F('hood_perf', ['Производительность, м³/ч', 'Производительность, м3/ч'], ['Макс. объем, м³/ч', 'Производительность, м³/ч']),
F('hood_light_count', ['Количество ламп'], ['Количество лампочек']),
F('hood_light_type', ['Тип освещения'], ['Тип освещения', 'Количество лампочек']),
F('hood_filter_count', ['Количество фильтров'], ['Количество жировых фильтров', 'Количество фильтров']),
F('hood_filter_ind', ['Индикатор загрязнения фильтра'], ['Индикация загрязнения фильтра', 'Индикатор загрязнения фильтра']),
F('hood_grease', ['Жировой фильтр'], ['Жировой фильтр']),
F('hood_grease_list', ['Жировой фильтр'], ['Жировой фильтр']),
F('hood_motor', ['Мотор'], ['Мотор']),
F('hood_energy_year', ['Годовое потребление электроэнергии, кВт/ч'], ['Годовое потребление электроэнергии, кВтч', 'Ориентировочное годовое потребление электроэнергии, кВтч']),
F('hood_light_power', ['Мощность освещения, Вт'], ['Общая мощность подсветки', 'Мощность освещения, Вт']),
F('duct_d', ['Диаметр воздуховода, мм'], ['Диаметр воздуховода']),
F('oven_kind', ['Вид'], ['Тип духовки']),
F('oven_volume', ['Объем, л'], ['Объем, л']),
F('oven_temp_max', ['Максимальная температура, °С', 'Максимальная температура, °C'], ['Максимальная температура в духовке, °C', 'Максимальная температура, °C']),
F('oven_probe', ['Точный термощуп (Celsius Cooking™)', 'Термощуп'], ['Термозонд']),
F('oven_energy', ['Потребление электроэнергии (вентиляционный нагрев), кВт⋅ч'], ['Потребление электроэнергии (вентиляционный нагрев), кВтч']),
F('oven_rails', ['Телескопические направляющие'], ['Направляющие для противней', 'Телескопические направляющие']),
F('oven_rails_levels', ['Количество уровней телескопических направляющих'], ['Направляющие для противней', 'Телескопические направляющие']),
F('oven_steam', ['Встроенная пароварка', 'Пароварка', 'Функция пара'], ['Тип духовки']),
F('oven_rails_stop', ['Стоп-функция телескопических направляющих'], ['Направляющие для противней', 'Телескопические направляющие']),
F('oven_rails_full', ['Полностью выдвижные телескопические направляющие'], ['Направляющие для противней', 'Телескопические направляющие']),
F('oven_door_glass', ['Количество стекол дверцы'], ['Количество стекол дверцы']),
F('oven_removable_glass', ['Съемный стеклопакет', 'Съёмный стеклопакет'], ['Возможность очистки стекол дверцы']),
F('oven_cool_fan', ['Вентилятор охлаждения'], ['Система вентилятора']),
F('oven_door', ['Дверца'], ['Температура поверхности дверцы']),
F('oven_soft_door', ['Плавное движение дверцы'], ['Шарнир дверцы']),
F('oven_light', ['Освещение', 'Подсветка', 'Освещение духовки'], ['Освещение', 'Освещение Двойное галогеновое', 'Двойное галогеновое', 'Подсветка']),
F('oven_calib', ['Калибровка температуры'], ['Калибровка температуры']),
F('oven_levels', ['Уровни приготовления, шт.'], ['Количество уровней для выпечки']),
F('oven_mw_power', ['Мощность микроволн, Вт'], ['Мощность микроволн, Вт']),
F('oven_stirrer', ['Распределение волн без вращающегося стола'], ['Технология генерации микроволн']),
F('oven_programs_count', ['Автоматические программы, шт', 'Автоматические программы, шт.'], ['Автоматические программы']),
F('oven_modes_count', ['Число режимов', 'Режимы нагрева, шт.'], ['Число режимов']),
F('oven_complect', ['Комплектация'], ['Приборы в комплекте', 'Комплектация']),
F('fridge_super_cool', ['Быстрое охлаждение (Super Сool)', 'Быстрое охлаждение (Super Cool)', 'Super Cool'], ['Super Cool']),
F('fridge_super_freeze', ['Быстрая заморозка (Fast Freeze)', 'Быстрая заморозка'], ['Super Freeze']),
F('fridge_freeze_capacity', ['Мощность замораживания, кг/24ч'], ['Мощность замораживания (24 ч)']),
F('fridge_storage_time', ['Время поддержания температуры при отключении электричества'], ['Время поддержания температуры при отключении электроэнергии']),
F('fridge_door_panels', ['Монтаж дверных панелей'], ['Крепление дверцы']),
F('fridge_wooden_tray', ['Большой выдвижной деревянный поднос'], ['Большой выдвижной деревянный сервировочный поднос', 'Выдвижной поднос']),
F('fridge_freezer_compartments', ['Количество отсеков (морозильное отделение)', 'Количество отсеков'], ['Отделение для замораживания']),
F('fridge_text_alarm', ['Текстовое предупреждение на дисплее'], ['Сигнализация открытой двери', 'Сигнализация повышения температуры']),
F('fridge_defrost', ['Система размораживания'], ['No Frost']),
F('fridge_vol', ['Общий полезный объем, л', 'Полезный объем, л'], ['Полезный объем', 'Полезный объем холодильного отделения']),
F('fridge_multibox', ['Многофункциональный контейнер (MultiBox)'], ['Контейнер для хранения сыра и масла']),
F('fridge_door_shelves', ['Количество полок на дверце'], ['Дверные полки']),
F('fridge_bottle_shelf', ['Полка для бутылок на дверце'], ['Дверная полка для бутылок']),
F('fridge_humidity', ['Автоматический контроль влажности'], ['Регулировка влажности']),
F('fridge_shelves', ['Количество полок, шт'], ['Количество съемных полок, шт.', 'Стеклянные полки, шт.']),
F('fridge_fresh', ['Зона свежести'], ['Зона свежести']),
F('fridge_adaptive', ['Адаптивный температурный контроль'], ['Адаптивный контроль температуры']),
F('fridge_alarm', ['Звуковая сигнализация', 'Световой сигнал о превышении температуры'], ['Сигнализация открытой двери']),
F('fridge_alarm_types', ['Звуковая сигнализация', 'Световой сигнал о превышении температуры'], ['Сигнализация открытой двери']),
F('fridge_feet', ['Регулировка ножек по высоте'], ['Ножки']),
F('fridge_hinge', ['Дверной упор', 'Перенавешиваемая дверь'], ['Расположение дверных шарниров']),
F('fridge_climate', ['Климатический класс', 'Климатический классс'], ['Климатический класс']),
F('fridge_energy_year', ['Годовое потребление электроэнергии, кВтч'], ['Ориентировочное годовое потребление электроэнергии, кВтч', 'Годовое потребление электроэнергии, кВтч']),
F('fridge_refrigerant', ['Хладагент'], ['Хладагент']),
F('fridge_compressors', ['Компрессор', 'Тип компрессора'], ['Тип компрессора']),
F('dw_spray', ['Зоны подачи воды (Spray™), шт.'], ['Количество зон подачи воды']),
F('dw_scs', ['Система самоочистки'], ['Система самоочистки Super Cleaning System™']),
F('dw_8steel', ['8 стальных элементов (8Steel™)', '8 стальных элементов'], ['8 стальных элементов']),
F('dw_delay', ['Отложенный старт'], ['Отсрочка старта']),
F('dw_door_open', ['Открывание двери'], ['Система сушки']),
F('dw_leak', ['Защита от протечек (AquaSafe™)', 'Защита от протечек'], ['Защита от протечек AquaSafe™', 'Система защиты от протечек AquaSafe™', 'Герметичное основание с защитой от протечек', 'Система Aqua safe']),
F('dw_salt_ind', ['Индикатор наличия соли и ополаскивателя'], ['Индикация наличия ополаскивателя', 'Индикатор наличия соли']),
F('dw_statuslight', ['Индикатор окончания цикла (StatusLight™)'], ['StatusLight', 'Индикатор состояния StatusLight™']),
F('dw_antisiphon', ['Встроенный антисифон'], ['Встроенный антисифон']),
F('dw_rear_leg', ['Регулируемая задняя ножка'], ['Задняя ножка, регулируемая спереди', 'Регулируемая задняя ножка']),
F('dw_pressure', ['Требуемое давление воды при заливе, МПа'], ['Требуемое давление воды при заливе, МПа']),
F('dw_temp_max', ['Максимальная температура, °С', 'Максимальная температура, °C'], ['Макс. температура воды на заливе, °C', 'Максимальная температура, °С']),
F('dw_hoses', ['Длина заливного / сливного шланга, м'], ['Длина заливного / сливного шланга, см']),
F('dw_energy_cycle', ['Энергопотребление, кВт/ цикл'], ['Потребление электроэнергии — Нормальная программа, кВтч']),
F('dw_water_cycle', ['Расход воды на цикл, л'], ['Расход воды']),
F('dw_water_year', ['Расход воды в год, л'], ['Расход воды за год']),
F('dw_zones_boost', ['Зоны усиленной мойки'], ['Система очистки']),
F('dw_complect', ['Комплектация'], ['Комплектация', 'Приборы в комплекте']),
F('capacity', ['Максимальная загрузка, кг', 'Загрузка белья, кг', 'Загрузка, кг', 'Вместимость комплектов'], ['Максимальная загрузка', 'Загрузка', 'Вместимость']),
F('wm_programs_count', ['Количество программ', 'Количество программ сушки'], ['Количество программ', 'Количество стандартных программ']),
F('wm_delay', ['Отложенный старт', 'Таймер отсрочки старта'], ['Отсрочка старта']),
F('wm_spin', ['Скорость отжима, об/мин'], ['Скорость отжима', 'Максимальная скорость отжима']),
F('wm_drum_vol', ['Объем барабана, л', 'Объем, л'], ['Размер барабана', 'Объем барабана']),
F('wm_drum_light', ['Подсветка барабана'], ['Освещение барабана Load Light™']),
F('wm_door_diam', ['Диаметр люка, см'], ['Диаметр загрузочного проема']),
F('wm_leak', ['Защита от протечек', 'Защита от протечек (AquaSafe™)'], ['Герметичное основание с защитой от протечек', 'Система Aqua safe', 'Aqua stop — устройство, перекрывающее воду в случае протечек', 'Защита от протечек AquaSafe™', 'Защита от протечек']),
F('wm_overflow', ['Защита от перелива'], ['Защита от перелива']),
F('wm_balance', ['Контроль дисбаланса'], ['Контроль дисбаланса']),
F('wm_drain', ['Система слива'], ['Система слива']),
F('wm_quattro', ['Жёсткое крепление барабана (Quattro™)'], ['Внутренняя конструкция Quattro™']),
F('wm_steelseal', ['Конструкция двери'], ['Уплотнитель дверцы']),
F('wm_counterweight', ['Противовесы'], ['Противовес']),
F('wm_activedrum', ['Уникальная конструкция барабана (Active Drum™)'], ['Барабан Active Drum™: бережная и эффективная стирка', 'Active Drum']),
F('wm_dose', ['Помощник дозировки (DoseAssist)'], ['Dose assist']),
F('wm_drum_mat', ['Материал барабана'], ['Барабан', 'Бак']),
F('wm_motor', ['Мотор'], ['Мотор']),
F('wm_temp_range', ['Температура воды'], ['Диапазон температур', 'Температура воды']),
F('wm_water_connect', ['Подключение к воде'], ['Подключение к водопроводу', 'Подключение к воде']),
F('wm_stack', ['Возможность установки в колонну', 'Простая установка в колонну'], ['Простая установка сушильной машины на стиральную машину']),
F('wm_heater', ['Мощность нагрева, кВт'], ['Мощность нагревателя']),
F('wm_modes', ['Режимы стирки'], ['Режимы стирки']),
F('wm_settings', ['Настройки'], ['Настройки']),
F('wm_feet', ['Регулируемые ножки'], ['Регулируемые ножки']),
F('wm_sensi', ['Адаптивная стирка (Sensi Save 2.0)', 'Адаптивная стирка'], ['Sensi Save 2.0 - регулировка уровня воды в зависимости от загрузки', 'Sensi Save 2.0']),
F('wm_ads', ['Автоматическое дозирование моющих средств', 'Автодозирование'], ['Система автоматического дозирования моющих средств (ADS)', 'Система Auto Dose', 'Dose assist']),
F('wm_individual', ['Индивидуальная Программа', 'Создание собственной программы'], ['Создание собственной программы']),
F('wm_wifi', ['Подключение по Вай-Фай (ConnectLife)', 'Подключение по Wi-Fi', 'ConnectLife', 'Возможность управления через Вай-Фай'], ['Wifi', 'ConnectLife.TRIR', 'Wi-Fi']),
F('dm_type', ['Тип сушки'], ['Тип сушильной машины']),
F('dm_door', ['Дверца'], ['Расположение дверных шарниров']),
F('dm_condensate', ['Конденсат'], ['Конденсат', 'Объем резервуара для воды']),
F('dm_water_tank', ['Резервуар для воды, л'], ['Объем резервуара для воды']),
F('coffee_cappuccino', ['Капучино'], ['Капучино']),
F('coffee_hot_milk', ['Горячее молоко'], ['Функция горячего молока']),
F('coffee_hot_water', ['Горячая вода'], ['Приготовление горячей воды для чая']),
F('coffee_temp', ['Регулировка температуры'], ['Регулировка температуры кофе, пара и воды']),
F('coffee_grind', ['Настройка степени помола'], ['Степени помола']),
F('coffee_profiles', ['Сохранение собственного рецепта'], ['Шесть пользовательских профилей']),
F('coffee_prebrew', ['Система предварительной варки'], ['Предварительное заваривание для максимального вкуса и аромата кофе']),
F('coffee_containers', ['Контейнеры'], ['Отделение для молотого кофе', 'Контейнер для воды', 'Объем контейнера для молока, мл']),
F('coffee_water_volume', ['Объем отсека для воды, л'], ['Контейнер для воды']),
F('coffee_servings', ['Количество порций, шт.'], ['Одновременное приготовление']),
F('coffee_light', ['Подсветка'], ['Освещение']),
F('mw_cool_door', ['Холодный фронт (Microwave CoolDoor)'], ['Температура поверхности дверцы']),
F('mw_soft_door', ['Плавное движение двери'], ['Шарнир дверцы']),
F('mw_rails', ['Направляющие телескопические частичновыдвижные на 1 уровне'], ['Направляющие для противней']),
F('warmer_defrost', ['Размораживание'], ['Функции']),
F('warmer_reheat', ['Разогрев пищи'], ['Разогревание пищи']),
F('warmer_cups', ['Подогрев тарелки, чашки'], ['Подходит для подогрева чашек, стаканов и посуды']),
F('warmer_temp_timer', ['Выбор температуры и времени таймера'], ['Функции']),
F('warmer_slow_cook', ['Медленное приготовление'], ['Подходит для медленного приготовления']),
F('warmer_keep_warm', ['Поддержание температуры и подогревание'], ['Функции']),
F('drawer_push_open', ['Механизм открывания', 'Нажимной механизм открывания'], ['Загрузочный проем']),
F('warmer_thermostat', ['Термостат'], ['Термостат']),
F('warmer_max_temp', ['Максимальная температура, °C', 'Максимальная температура, °С'], ['Настройка температуры (°C)', 'Настройка температуры (°С)']),
F('vacuum_levels', ['Количество уровней вакуума'], ['3 уровня вакуума']),
F('vacuum_seal_levels', ['Количество уровней продолжительности запайки'], ['3 продолжительности запайки пакетов']),
F('vacuum_oven_install', ['Возможность установки под духовой шкаф'], ['Возможность установки под духовым шкафом']),
F('vacuum_external_tube', ['Трубка для внешнего вакуумирования'], ['Трубка для внешнего вакуумирования']),
F('vacuum_pump_rate', ['Интенсивность откачки воздуха, м³/ч'], ['Интенсивность откачки воздуха']),
F('wm_load_type', ['Загрузка', 'Тип загрузки'], ['Тип загрузки'])
];
const DIM_IDS = new Set(['width', 'height', 'depth', 'wm_door_diam']);
const LONG_LIST_IDS = new Set(['wm_modes', 'wm_settings', 'dw_zones_boost', 'fridge_alarm_types', 'hood_grease_list', 'dw_complect', 'oven_complect', 'dm_condensate']);
const MM_NAME_RE = /мм|mm/i;
const HOB_POWER_IDS = new Set(['burner_fl', 'burner_fr', 'burner_rl', 'burner_rr', 'burner_left', 'hob_center_power']);
const ZONE_SIZE_IDS = new Set(['zone_fl_cm', 'zone_fr_cm', 'zone_rl_cm', 'zone_rr_cm', 'zone_left_cm', 'zone_center_cm']);
const POWER_CONN_IDS = new Set(['power_conn', 'wm_heater']);
const PRESENCE_IDS = new Set(['oven_removable_glass', 'fridge_bottle_shelf', 'fridge_humidity', 'fridge_feet', 'fridge_alarm', 'oven_rails', 'oven_cool_fan', 'oven_soft_door', 'oven_probe', 'dw_scs', 'oven_stirrer', 'fridge_adaptive', 'wm_stack', 'dw_antisiphon', 'wm_feet', 'wm_sensi', 'wm_ads', 'wm_individual', 'wm_wifi', 'child_lock']);
const VALUE_ALIASES = {
'*': { 'да': ['да', 'есть', 'yes', '+', 'вкл'], 'нет': ['нет', 'отсутствует', 'no', '—', '-', 'нет.'] },
type: { 'электрическая': ['электрическая', 'мультифункциональная', 'компактная духовка с функцией свч', 'hi-light', 'hilight'], 'индукционная': ['индукционная', 'индукция'], 'газовая': ['газовая', 'газ'], 'встраиваемая': ['встраиваемая', 'полностью встраиваемая'] },
install: { 'отдельностоящая': ['отдельностоящая', 'отдельностоящий', 'отдельностоящий прибор', 'соло', 'freestanding'], 'встраиваемая': ['встраиваемая', 'полностью встраиваемая', 'встраиваемый прибор'] },
color: { 'белый': ['белый', 'white', 'белое'], 'черный': ['черный', 'чёрный', 'black', 'черное', 'чёрное', 'черное стекло', 'графит', 'черный графит'], 'серебристый': ['серебристый', 'inox', 'нержавеющая сталь', 'сталь', 'silver', 'титан'] },
country: { 'швеция': ['швеция', 'sweden'], 'словения': ['словения', 'slovenia'], 'сербия': ['сербия', 'serbia'], 'китай': ['китай', 'china'] },
mount: { 'над столешницей': ['над столешницей', 'внакладку'], 'в один уровень со столешницей': ['в один уровень со столешницей', 'вровень со столешницей'] },
control_type: { 'электронное': ['электронное', 'сенсорное', 'сенсорное управление', 'сенсорный дисплей', 'сенсор плавного контроля slidertouch', 'slidertouch', 'touch', 'по сенсору или по времени', 'сенсорные', 'полноцветный сенсорный дисплей'],  'механическое': ['механическое', 'поворотные', 'ручки', 'поворотные переключатели'], 'кнопочное': ['кнопочное', 'кнопки', 'кнопочные'] },
switches: { 'сенсорные': ['сенсорные', 'сенсорные (slider touch)', 'сенсор плавного контроля slidertouch', 'сенсорное управление', 'сенсорное', 'slidertouch'], 'поворотные': ['поворотные', 'механическое', 'поворотные переключатели'], 'кнопочные': ['кнопочные', 'кнопки', 'кнопочное'] },
ignition: { 'да': ['да', 'есть', 'автоматический электроподжиг варочной поверхности', 'автоматический электроподжиг', 'электроподжиг'] },
hood_light_type: { 'светодиодное': ['светодиодное', 'led', 'светодиодное освещение'] },
child_lock: { 'да': ['да', 'есть', 'электронная блокировка дверцы', 'блокировка панели управления kidsafe', 'блокировка панели управления'] },
dw_salt_ind: { 'да': ['да', 'есть', 'сообщение на дисплее'] },
fridge_defrost: { 'автоматическая': ['автоматическая', 'no frost в холодильном отделении', 'в холодильном отделении'] },
dw_door_open: { 'автоматическое': ['автоматическое', 'auto door open drying'] },
dm_type: { 'тепловой насос': ['тепловой насос'] },
collection: { 'classic': ['classic', 'классика (classic)', 'классика'], 'essence': ['essence', 'эссенция (essence)', 'эссенция'], 'logic': ['logic', 'лоджик (logic)', 'лоджик'], 'style+': ['style+', 'style plus', 'стайл+'], 'style': ['style', 'стайл'], 'craft': ['craft', 'крафт'], 'elements': ['elements', 'элементс'] },
design_edges: { 'металлическая рамка': ['металлическая рамка', 'боковые профили из нержавеющей стали'] },
coffee_light: { 'светодиодное': ['светодиодное', 'светодиодное освещение', 'led'] },
display: { 'tft': ['tft', 'цветной (tft)', 'tft дисплей с сенсорными кнопками'],  'lcd': ['lcd', 'жк-дисплей', 'жк', 'светодиодный с иконками (icon led)'] },
oven_light: { 'галогенное двустороннее': ['галогенное двустороннее', 'двойное галогеновое', 'галогенное, двустороннее', '2 галогенных'] }
};
function normName(s) { return String(s || '').replace(/[™®]/g, '').replace(/[«»"']/g, '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').replace(/ё/g, 'е').trim().toLowerCase(); }
function stripDecor(s) { return String(s || '').replace(/[™®]/g, '').replace(/[«»"']/g, '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim(); }
function uniDash(s) { return normName(s).replace(/[–—−]/g, '-').replace(/°c|°/g, '').replace(/\s+/g, ''); }
function parseFlexibleNumber(s) { const m = String(s || '').replace(',', '.').match(/-?\d+(?:\.\d+)?/); return m ? Number(m[0]) : null; }
function parseAllNumbers(s) { const m = String(s || '').replace(/,/g, '.').match(/\d+(?:\.\d+)?/g); return m ? m.map(Number) : []; }
const sleep = ms => new Promise(r => setTimeout(r, ms));
function textOf(el) {
if (!el) return '';
const c = el.cloneNode(true);
c.querySelectorAll('.glossary-tooltip,.k-tooltip,script,style,svg,.ak-inline').forEach(n => n.remove());
return c.textContent.replace(/\s+/g, ' ').trim();
}
function getByNames(map, names) {
for (const n of names) {
if (map[n] != null && map[n] !== '') return map[n];
const hit = Object.keys(map).find(k => normName(k) === normName(n));
if (hit) return map[hit];
}
for (const n of names) {
const nn = normName(n);
if (nn.length < 6) continue;
const hit = Object.keys(map).find(k => { const kn = normName(k); if (kn === nn) return false; return (kn.startsWith(nn) || nn.startsWith(kn)) && Math.min(kn.length, nn.length) >= 6; });
if (hit && map[hit] != null && map[hit] !== '') return map[hit];
}
return null;
}
function findFieldByName(name) { return SPEC_FIELDS.find(f => f.namesOurs.concat(f.namesOff).some(n => normName(n) === normName(name))); }
function isYesValue(s) { return /^(да|есть|yes|\+|включено)(\s*,|\s|$)/i.test(String(s || '').trim()); }
function isNoValue(s) { return /^(нет|отсутствует|no|—|-)(\s*,|\s|$)/i.test(String(s || '').trim()); }
function normValue(raw, fieldId) {
const vn = normName(stripDecor(raw)).replace(/\s*\/\s*/g, '/');
for (const dict of [VALUE_ALIASES[fieldId] || {}, VALUE_ALIASES['*'] || {}]) {
for (const [canon, list] of Object.entries(dict)) { if (list.some(x => normName(x).replace(/\s*\/\s*/g, '/') === vn)) return canon; }
}
return vn.replace(/\bесть\b/g, 'да').replace(/\s+/g, ' ').trim();
}
function hasSteam(s) { return /паром|пара\b|пароварк|steam/i.test(String(s || '')); }
function toCm(raw, name) {
const nums = parseAllNumbers(raw);
if (!nums.length) return null;
let mm = null;
if (/мм|mm/i.test(raw)) mm = true;
else if (/см|cm/i.test(raw)) mm = false;
else if (MM_NAME_RE.test(name || '')) mm = true;
else if (/см|cm/i.test(name || '')) mm = false;
else mm = nums.some(n => n >= 200);
return nums.map(n => mm ? n / 10 : n);
}
function dimsEqual(a, an, b) {
const pa = toCm(a, an), pb = toCm(b, null);
if (!pa || !pb || !pa.length || pa.length !== pb.length) return false;
return pa.every((n, i) => Math.abs(n - pb[i]) < 0.051);
}
function formatCm(raw, name) { const parts = toCm(raw, name); if (!parts) return String(raw || ''); return parts.map(n => String(n)).join(' х '); }
function setEqualTol(A, B, tol) {
if (!A.length || A.length !== B.length) return false;
const used = B.map(() => false);
return A.every(a => { const i = B.findIndex((b, j) => !used[j] && Math.abs(a - b) < tol); if (i < 0) return false; used[i] = true; return true; });
}
function nicheSetEqual(a, b) {
const pa = parseAllNumbers(a);
const pb = parseAllNumbers(b).map(n => n >= 200 ? n / 10 : n);
if (!pa.length || !pb.length) return null;
if (pa.length === pb.length) return setEqualTol(pa, pb, 0.31);
const longer = pa.length > pb.length ? pa : pb, shorter = pa.length > pb.length ? pb : pa;
if (longer.length === shorter.length + 1) { for (let i = 0; i < longer.length; i++) { if (setEqualTol(longer.slice(0, i).concat(longer.slice(i + 1)), shorter, 0.31)) return true; } }
return false;
}
function unitMm(raw, name) {
const s = String(raw || ''); const n = parseFlexibleNumber(s);
if (n == null) return null;
if (/мм|mm/i.test(s)) return n;
if (/см|cm/i.test(s)) return n * 10;
if (/м\b|m\b/i.test(s)) return n * 1000;
if (/мм|mm/i.test(name || '')) return n;
if (/см|cm/i.test(name || '')) return n * 10;
if (/\bм\b/i.test(name || '')) return n * 1000;
return n >= 500 ? n : (n >= 20 ? n * 10 : n * 1000);
}
function splitLongList(text) {
const s = String(text || '').replace(/<li[^>]*>/gi, '\n• ').replace(/<\/li>/gi, '').replace(/<\/?ul[^>]*>/gi, '').replace(/<br\s*\/?>/gi, '\n');
return s.split(/\s*(?:\n|\/|;|\.\s*,|,\s+)\s*/).map(p => p.replace(/^[\s•\-\–\—\*]+/, '').replace(/[\s.,]+$/, '').replace(/\s+/g, ' ').trim()).filter(p => p.length >= 2);
}
function splitOfficialList(text) {
const s = String(text || '').replace(/<li[^>]*>/gi, '\n• ').replace(/<\/li>/gi, '').replace(/<\/?ul[^>]*>/gi, '').replace(/<br\s*\/?>/gi, '\n');
return s.split(/\s*(?:\n|;|\s+\/\s+|\/\s+|\s+\/|,\s+|\.\s*,)\s*/).map(p => p.replace(/^[\s•\-\–\—\*]+/, '').replace(/[\s.,]+$/, '').replace(/\s+/g, ' ').trim()).filter(p => p.length >= 2);
}
function extractItemTitle(item) {
const s = String(item || '');
const m = s.match(/^([^:;\.\–\—]{2,60}?)(?:\s*[:;]\s*|\s+[-–—]\s+|$)/);
if (m && m[1] && m[1].length >= 2) return normName(m[1]);
return normName(s);
}
function stemWord(w) { return normName(w).split(/\s+/)[0].replace(/(режим|программа|стирка|сушка)$/, '').replace(/(ый|ий|ой|ая|яя|ое|ее|ье|ь|й)$/, ''); }
function stemRu(w) { return w.replace(/(ами|ями|ого|его|ому|ему|ыми|ими|ой|ей|ая|яя|ое|ее|ые|ие|ый|ий|ов|ев|ом|ем|ам|ям|ах|ях|у|ю|а|я|ы|и|е|о|ь|й)$/, ''); }
function tokens(s) { return normName(s).split(/[^а-яеa-z0-9]+/).filter(t => t.length > 2).map(stemRu); }
function itemSimilar(a, b) {
const na = normName(a), nb = normName(b);
if (!na || !nb) return false;
if (na === nb || na.includes(nb) || nb.includes(na)) return true;
const A = tokens(a), B = tokens(b);
if (!A.length || !B.length) return false;
const hit = A.filter(t => B.some(u => u === t || u.startsWith(t) || t.startsWith(u))).length;
const need = Math.min(A.length, B.length);
return need === 1 ? hit === 1 && A.length === B.length : hit >= need;
}
function titlesSimilar(a, b) {
if (!a || !b) return false;
if (a === b) return true;
const minL = Math.min(a.length, b.length);
if (minL < 3) return false;
if (a.includes(b) || b.includes(a)) return true;
const short = a.length < b.length ? a : b, long = a.length < b.length ? b : a;
if (short.length >= 3 && long.startsWith(short.replace(/ый|ая|ое|ой|режим|режима|режиму$/g, ''))) return true;
const wa = a.split(/\s+/).length, wb = b.split(/\s+/).length;
if (wa === 1 || wb === 1) { const sa = stemWord(a), sb = stemWord(b); if (sa.length >= 3 && sb.length >= 3 && (sa.startsWith(sb) || sb.startsWith(sa))) return true; }
return itemSimilar(a, b);
}
function compareLongLists(a, b) {
const A = splitLongList(a), B = splitOfficialList(b);
if (!A.length && !B.length) return { status: null, items: { ours: [], off: [] } };
const Aitems = A.map(t => ({ text: t, title: extractItemTitle(t), ok: false }));
const Bitems = B.map(t => ({ text: t, title: extractItemTitle(t), ok: false }));
Aitems.forEach(ai => { const j = Bitems.findIndex(bj => !bj.ok && (titlesSimilar(ai.title, bj.title) || itemSimilar(ai.text, bj.text))); if (j >= 0) { ai.ok = true; Bitems[j].ok = true; } });
const uO = Aitems.filter(m => !m.ok).length;
let status;
if (uO === 0 && Bitems.filter(m => !m.ok).length === 0) status = 'ok';
else if (Aitems.length - uO > 0) status = 'partial';
else status = 'diff';
return { status, items: { ours: Aitems, off: Bitems } };
}
function valuesEqual(a, b, field) {
if (a == null || b == null || a === '' || b === '') return null;
if (isYesValue(a) && isYesValue(b)) return true;
if (isNoValue(a) && isNoValue(b)) return true;
if (isYesValue(a) && isNoValue(b)) return false;
if (isNoValue(a) && isYesValue(b)) return false;
if (field && (field.id === 'oven_kind' || field.id === 'type' || field.id === 'oven_steam')) {
if (hasSteam(a) && hasSteam(b)) return true;
if (field.id === 'oven_steam') return (isYesValue(a) || hasSteam(a)) === hasSteam(b);
}
if (field && field.id === 'oven_rails_stop') {
const has = /телескоп|фиксац|стоп|stop/i.test(String(b));
if (isYesValue(a)) return has;
if (isNoValue(a)) return !has;
return has;
}
if (field && field.id === 'oven_rails_full') {
const has = /полностью выдвижн|полным выдвижением|полновыдвижн|full extension|vollauszug|фиксацией|телескопическ/i.test(String(b));
if (isYesValue(a)) return has;
if (isNoValue(a)) return !has;
return has;
}
if (field && field.id === 'fridge_wooden_tray') { if (isYesValue(a)) return /выдвижн.*поднос|поднос.*выдвижн/i.test(String(b)); if (isNoValue(a)) return !/выдвижн.*поднос|поднос.*выдвижн/i.test(String(b)); return itemSimilar(a, b); }
if (field && field.id === 'fridge_freezer_compartments') { const na = parseAllNumbers(a), nb = parseAllNumbers(b); if (!na.length || !nb.length) return null; return na[na.length - 1] === nb[nb.length - 1]; }
if (field && field.id === 'warmer_max_temp') {
const target = parseAllNumbers(a), range = parseAllNumbers(b);
if (!target.length || !range.length) return null;
return target[target.length - 1] === range[range.length - 1];
}
if (field && field.id === 'coffee_water_volume') {
const na = parseFlexibleNumber(a), nb = parseFlexibleNumber(b);
if (na == null || nb == null) return null;
return Math.abs(na - nb) < 0.051;
}
if (field && field.id === 'coffee_grind') {
const na = parseAllNumbers(a), nb = parseAllNumbers(b);
if (!na.length || !nb.length) return null;
return na[na.length - 1] === nb[nb.length - 1];
}
if (field && field.id === 'mw_rails') {
const n = normName(b);
return /частично выдвижн.*телескоп|телескоп.*частично выдвижн/.test(n) && /1-м уровне|1 уровне/.test(n);
}
if (field && field.id === 'oven_rails_levels') {
const la = parseAllNumbers(a)[0], lb = parseAllNumbers(b)[0];
if (la == null || lb == null) return null;
return la === lb;
}
if (field && ['coffee_cappuccino','coffee_hot_milk','coffee_hot_water','coffee_temp','coffee_profiles','coffee_prebrew','coffee_light','mw_cool_door','mw_soft_door','warmer_defrost','warmer_reheat','warmer_cups','warmer_temp_timer','warmer_slow_cook','warmer_keep_warm','drawer_push_open','warmer_thermostat','vacuum_oven_install','vacuum_external_tube'].includes(field.id)) {
const n = normName(b);
if (field.id === 'mw_cool_door') return /охлаждаем.*двер|cooldoor/.test(n);
if (field.id === 'mw_soft_door') return /плавн.*открыв|плавн.*закрыв/.test(n);
if (field.id === 'drawer_push_open') return /открывани.*нажати|нажати/.test(n);
return isYesValue(a) ? (isYesValue(b) || /да/.test(n) || (field.id === 'warmer_defrost' && /разморажив/.test(n)) || (field.id === 'warmer_temp_timer' && /выбор температур.*времен/.test(n)) || (field.id === 'warmer_keep_warm' && /поддержани.*температур|подогреван/.test(n)) || (field.id === 'coffee_light' && /светодиодн|led|освещен/.test(n))) : null;
}
if (field && field.id === 'vacuum_levels') return /3 уровня вакуума/.test(normName(field.namesOff.join(' ') + ' ' + b)) && parseAllNumbers(a)[0] === 3;
if (field && field.id === 'vacuum_seal_levels') return /3 продолжительност.*запайк/.test(normName(field.namesOff.join(' ') + ' ' + b)) && parseAllNumbers(a)[0] === 3;
if (field && field.id === 'vacuum_pump_rate') {
const na = parseFlexibleNumber(a), nb = parseFlexibleNumber(b);
return na == null || nb == null ? null : Math.abs(na - nb) < 0.001;
}
if (field && field.id === 'wm_quattro') return (!isNoValue(a) && String(a).trim() !== '') === (!isNoValue(b) && String(b).trim() !== '');
if (field && field.id === 'wm_motor') {
const cls = s => { const t = normName(s); if (/бесщеточ|brushless|инвертор|inverter/.test(t)) return 'inv'; if (/коллектор/.test(t)) return 'coll'; return t; };
return cls(a) === cls(b);
}
if (field && field.id === 'wm_water_connect') {
const tok = s => { const t = normName(s); return [/холод|cold/.test(t), /горяч|hot/.test(t)]; };
const A = tok(a), B = tok(b);
return A[0] === B[0] && A[1] === B[1];
}
if (field && field.id === 'wm_drain') { const p = s => /насос|pump/.test(normName(s)); if (p(a) && p(b)) return true; }
if (field && field.id === 'wm_temp_range') {
if (uniDash(a) === uniDash(b)) return true;
const pa = parseAllNumbers(a), pb = parseAllNumbers(b);
if (pa.length && pb.length && pa[pa.length - 1] === pb[pb.length - 1]) return true;
}
if (field && field.id === 'collection') {
const canon = s => { const n = normName(s); for (const [c, list] of Object.entries(VALUE_ALIASES.collection || {})) { if (list.some(x => n.includes(normName(x)))) return c; } return n; };
const ca = canon(a), cb = canon(b);
if (ca === cb) return true;
const da = (String(a).match(/\d+/) || [''])[0], db = (String(b).match(/\d+/) || [''])[0];
if (da && db) return da === db;
return false;
}
if (field && LONG_LIST_IDS.has(field.id)) { const r = compareLongLists(a, b); return r.status === 'ok'; }
if (field && field.id === 'niche') return nicheSetEqual(a, b);
if (field && DIM_IDS.has(field.id)) return dimsEqual(a, field.namesOurs[0], b);
if (field && POWER_CONN_IDS.has(field.id)) {
const na = parseFlexibleNumber(a), nb = parseFlexibleNumber(b);
if (na == null || nb == null) return null;
if (na > 0 && nb > 0) {
if (na < 100 && nb >= 100) return Math.abs(na * 1000 - nb) < Math.max(2, nb * 0.005);
if (nb < 100 && na >= 100) return Math.abs(na - nb * 1000) < Math.max(2, na * 0.005);
}
return Math.abs(na - nb) < 0.051;
}
if (field && field.id === 'cord') { const ma = unitMm(a, field.namesOurs[0]), mb = unitMm(b, b); if (ma == null || mb == null) return null; return Math.abs(ma - mb) < 11; }
if (field && field.id === 'dw_hoses') {
const ma = String(a).split('/').map(x => unitMm(x, field.namesOurs[0])).filter(x => x != null);
const mb = String(b).split('/').map(x => unitMm(x, b)).filter(x => x != null);
if (!ma.length || !mb.length || ma.length !== mb.length) return null;
return ma.every((n, i) => Math.abs(n - mb[i]) < 11);
}
if (field && (field.id === 'wm_delay' || field.id === 'dw_delay')) { const pa = parseAllNumbers(a), pb = parseAllNumbers(b); if (!pa.length || !pb.length) return null; return pa[pa.length - 1] === pb[pb.length - 1]; }
if (field && field.id === 'fridge_climate') {
const ta = [...new Set((String(a).match(/\b(SN|ST|N|T)\b/g) || []).map(s => s.toUpperCase()))].sort();
const tb = [...new Set((String(b).match(/\b(SN|ST|N|T)\b/g) || []).map(s => s.toUpperCase()))].sort();
return ta.length && tb.length && ta.join(',') === tb.join(',');
}
if (field && field.id === 'display') {
const tok = s => { const m = String(s).match(/tft|lcd|fstn|led|жк/i); return m ? (m[0] === 'ЖК' ? 'lcd' : m[0].toLowerCase()) : ''; };
const ta = tok(a), tb = tok(b);
if (ta && tb) return ta === tb;
return null;
}
if (field && field.id === 'hood_grease') {
const norm = s => String(s).toLowerCase().replace(/металлическ/g, 'нержавеющая сталь');
const nb = norm(b);
const items = String(a).split(/[,;\n]+/).map(s => norm(s).trim()).filter(Boolean);
return items.length ? items.every(it => nb.includes(it)) : null;
}
if (field && field.id === 'fridge_fresh') return (isNoValue(a) === isNoValue(b));
if (field && field.id === 'dm_door') { const aRev = /перенавеш/.test(String(a)); const bRev = /\/|влево|вправо/.test(String(b)); return aRev && bRev; }
if (field && field.id === 'fridge_hinge') {
if (/\/|влево|вправо/.test(String(b))) return isYesValue(a) || /справа|слева|перенавеш/.test(String(a));
return normValue(a, field.id) === normValue(b, field.id);
}
if (field && field.id === 'oven_light') {
// Для освещения сравниваем два независимых признака: галогенная технология и двойное исполнение.
// «2 галогенных» — такой же вариант двойной галогенной подсветки.
const halA = /галоген|halogen/i.test(String(a)), halB = /галоген|halogen/i.test(String(b));
const dblRe = /двусторон|двойн|(?:^|\D)2\s*галоген|двух\s+галоген|две\s+галоген/i;
const dblA = dblRe.test(String(a)), dblB = dblRe.test(String(b));
if (halA || halB || dblA || dblB) return halA === halB && dblA === dblB;
}
if (field && field.id === 'wm_steelseal') return /steel seal|стальн.*уплотн|металлич.*уплотн/i.test(String(a)) === /steel seal|стальн.*уплотн/i.test(String(b));
if (field && HOB_POWER_IDS.has(field.id)) {
let pa = String(a).split('/').map(x => parseFlexibleNumber(x)).filter(x => x != null);
let pb = String(b).split('/').map(x => parseFlexibleNumber(x)).filter(x => x != null);
if (!pa.length || !pb.length) return null;
if (field.id === 'hob_center_power') {
 if (pa.length !== pb.length) return false;
 pa = pa.map(n => n > 100 ? n / 1000 : n);
 pb = pb.map(n => n > 100 ? n / 1000 : n);
}
const n = Math.min(pa.length, pb.length);
for (let i = 0; i < n; i++) { if (Math.abs(pa[i] - pb[i]) > 0.06) return false; }
return true;
}
if (field && ZONE_SIZE_IDS.has(field.id)) {
const pa = parseAllNumbers(a).sort((x, y) => x - y);
const pb = parseAllNumbers(b).map(n => n >= 100 ? n / 10 : n).sort((x, y) => x - y);
if (!pa.length || !pb.length) return null;
if (pa.length !== pb.length) return false;
return pa.every((n, i) => Math.abs(n - pb[i]) < 0.21);
}
if (field && field.id === 'hob_expand') {
const oc = parseFlexibleNumber(b), ourC = parseFlexibleNumber(a);
if (ourC != null && oc != null) return ourC === oc;
if (isYesValue(a) || /двухконтур/i.test(String(a))) return oc != null && oc > 0;
if (isNoValue(a)) return oc == null || oc === 0;
return null;
}
if (field && field.id === 'wok') return /wok|вок/i.test(String(a)) === /wok|вок/i.test(String(b));
if (field && field.id === 'mount') {
const normM = s => String(s).toLowerCase().replace(/ё/g, 'е').split(/[,\/;\n]+/).map(x => { x = x.trim(); if (/внакладку|над столешницей/.test(x)) return 'над'; if (/вровень|в один уровень/.test(x)) return 'уровень'; return x; }).filter(Boolean).sort();
const ma = normM(a), mb = normM(b);
return ma.length && mb.length && ma.join(',') === mb.join(',');
}
if (field && field.id === 'material') {
const normMat = s => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/нерж\.?\s*сталь|нержавейк[аи]|нержавеющ[а-яё]*|inox/g, 'нержавеющая сталь').replace(/\s+и\s+/g, ', ').replace(/\s*,\s*/g, ', ').replace(/\s+/g, ' ').trim();
const a1 = normMat(a), b1 = normMat(b);
if (a1 && b1 && (a1 === b1 || a1.replace(/\s/g, '') === b1.replace(/\s/g, ''))) return true;
if (a1 && b1 && (a1.includes(b1) || b1.includes(a1)) && Math.min(a1.length, b1.length) >= 4) return true;
}
if (field && PRESENCE_IDS.has(field.id)) return isNoValue(a) === isNoValue(b);
const na = normValue(a, field && field.id), nb = normValue(b, field && field.id);
if (na === nb || na.replace(/\s/g, '') === nb.replace(/\s/g, '')) return true;
if (uniDash(a) === uniDash(b)) return true;
const fa = parseFlexibleNumber(na), fb = parseFlexibleNumber(nb);
if (fa != null && fb != null && Math.abs(fa - fb) < 0.051 && String(na).length < 24 && String(nb).length < 24) return true;
if ((na.includes(nb) || nb.includes(na)) && Math.min(na.length, nb.length) >= 3) return true;
return itemSimilar(na, nb);
}
function formatOfficialDisplay(field, offRaw, offName) {
if (offRaw == null || offRaw === '') return { display: '', notes: [] };
const notes = []; let display = String(offRaw);
if (field && ZONE_SIZE_IDS.has(field.id)) { display = parseAllNumbers(offRaw).map(n => n >= 100 ? n / 10 : n).join(' / ') + ' см'; notes.push('на оф. в мм → см'); return { display, notes }; }
if (field && DIM_IDS.has(field.id)) { display = formatCm(offRaw, offName || ''); if (/\d{3,}/.test(String(offRaw)) && !/см|cm/i.test(String(offRaw))) notes.push('на оф. в мм → см: ' + display); }
return { display, notes };
}
function extractModelText(text) {
const s = String(text || '').replace(/https?:\/\/[^\s]+/gi, ' ');
const m = s.match(/\b([A-Z]{1,3}\d{2,5}[A-Z]{0,3}\d{0,4}[A-Z]{0,2})\b/i);
if (m && /\d/.test(m[1])) return m[1].toUpperCase();
const m2 = s.match(/\b([A-Z]{1,5})\s?(\d{2,4}[A-Z0-9]{2,12})(?:[\s-]+([A-Z]\b))?/);
if (m2 && /\d/.test(m2[2])) return (m2[1] + ' ' + m2[2] + (m2[3] ? ' ' + m2[3] : '')).toUpperCase();
return '';
}
function extractModel(text) {
const fromText = extractModelText(text);
if (fromText) return fromText;
const urlMatch = String(location.pathname || '').match(/asko-([a-z0-9]+)\.html/i);
if (urlMatch) { const c = urlMatch[1].toUpperCase(); if (/[A-Z].*\d/.test(c)) return c; }
return '';
}
function modelCore(model) { const m = String(model || '').toUpperCase().match(/([A-Z]{1,5}\d{2,6})/); return m ? m[1] : ''; }
function normModelKey(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]+/g, ''); }
function parseOursDocument(doc) {
const map = {};
doc.querySelectorAll('.characteristics__row, .spec-row, .product-specs li, .props__item, tr').forEach(row => {
if (row.closest('#ak-root')) return;
const nameEl = row.querySelector('.characteristics__name, .spec-name, dt, .name, th');
const valEl = row.querySelector('.characteristics__property, .spec-value, dd, .value, td:last-child');
if (nameEl && valEl) {
const name = textOf(nameEl).trim();
let val = textOf(valEl).trim();
const ul = valEl.querySelector('ul');
if (ul) val = [...ul.querySelectorAll('li')].map(textOf).join('\n');
if (name && map[name] == null) map[name] = val;
}
});
return map;
}
const CMP_ROW_SEL = '.compare-table-block__row.js-compare-row, .compare-table__row, .compare-row';
const CMP_NAME_SEL = '.js-compare-cell-title, .compare-table__name, .compare-cell--title, th';
const CMP_CELL_SEL = '.js-compare-cell:not(.js-compare-cell-title), .compare-table__value, .compare-cell--value, td:not(:first-child)';
const CMP_CARD_SEL = '.comparison-card.comparison__items-card, .comparison-card, .compare-item, .compare-table__col';
function parseOursCompare() {
const products = [...document.querySelectorAll(CMP_CARD_SEL)].map(card => {
const a = card.querySelector('a[href*="/catalog/"]') || card.querySelector('a');
const title = (a && (a.getAttribute('title') || a.innerText)) || card.innerText;
const href = a ? a.href : '';
return { href, title: String(title).replace(/\s+/g, ' ').trim(), model: extractModel(title) || extractModel(href) };
}).filter(p => p.model);
const specs = products.map(() => ({}));
document.querySelectorAll(CMP_ROW_SEL).forEach(row => {
const name = textOf(row.querySelector(CMP_NAME_SEL));
if (!name) return;
[...row.querySelectorAll(CMP_CELL_SEL)].forEach((cell, i) => { if (specs[i]) specs[i][name] = textOf(cell); });
});
return products.map((p, i) => Object.assign({ specs: specs[i] || {} }, p));
}
async function waitCompareItems() {
for (let i = 0; i < 12; i++) { const items = parseOursCompare(); if (items.length) return items; await sleep(700); }
return parseOursCompare();
}
function gmFetch(url, ms) {
const wait = ms || GM_FETCH_TIMEOUT;
return new Promise((resolve, reject) => {
if (!url || typeof url !== 'string') { reject(new Error('пустой URL')); return; }
let done = false;
const finish = (fn, v) => { if (done) return; done = true; fn(v); };
try {
GM_xmlhttpRequest({ method: 'GET', url, timeout: wait, headers: { 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Referer': OFFICIAL_ORIGIN + '/' },
onload: r => finish(resolve, r), onerror: e => finish(reject, e || new Error('net')), ontimeout: () => finish(reject, new Error('timeout')) });
} catch (e) { finish(reject, e); }
setTimeout(() => finish(reject, new Error('timeout')), wait + 800);
});
}
async function fetchWithRetry(url, tries, ms) {
let lastErr = null;
for (let i = 0; i < (tries || 1); i++) {
try { const r = await gmFetch(url, ms); if (r && (r.status === 200 || r.status === 0) && (r.responseText || '').length > 500) return r; lastErr = new Error('http ' + (r && r.status)); }
catch (e) { lastErr = e; }
if (i < (tries || 1) - 1) await sleep(700);
}
throw lastErr || new Error('fetch failed');
}
function enrichOfficial(map) {
const entries = Object.entries(map);
const renames = [
[/super cool/i, 'Super Cool'], [/адаптивный контроль температуры/i, 'Адаптивный контроль температуры'],
[/statuslight/i, 'StatusLight'], [/8 steel/i, '8 стальных элементов'],
[/^барабан active drum/i, 'Active Drum'], [/защита от протечек aquasafe/i, 'Защита от протечек (AquaSafe™)']
];
renames.forEach(([re, nk]) => { const orig = entries.find(([k, v]) => re.test(k) && String(v).length <= 40); if (orig && map[nk] == null) map[nk] = orig[1]; });
const zoneEntries = entries.filter(([k]) => /зоны|zone/i.test(k));
if (!getByNames(map, ['Тип'])) {
const types = zoneEntries.filter(([k]) => /тип|type/i.test(k)).map(([_, v]) => String(v).toLowerCase()).join(' ');
const all = entries.map(([k, v]) => k + ' ' + v).join(' ').toLowerCase();
if (/индукцион/.test(types) || /индукцион/.test(all)) map['Тип'] = 'индукционная';
else if (/hi-?light|radiant|powerzone|экспресс/.test(types)) map['Тип'] = 'электрическая';
else if (/вок|wok|газ/.test(all)) map['Тип'] = 'газовая';
}
const POS = [
{ canon: 'Передняя левая', re: /передней левой|left front/i },
{ canon: 'Передняя правая', re: /передней правой|front right/i },
{ canon: 'Задняя левая', re: /задней левой|rear left/i },
{ canon: 'Задняя правая', re: /задней правой|rear right/i },
{ canon: 'Левая', re: /средней слева|средняя левая|middle left/i }
];
let boostAny = false, bridgeAny = false, wokAny = false, expandCount = 0, totalW = 0, totalAny = false;
POS.forEach(p => {
let nom = null, boost = null, size = null, type = null;
entries.forEach(([k, v]) => {
if (!p.re.test(k)) return;
const kl = k.toLowerCase();
if (/тип|type/.test(kl)) type = String(v);
else if (/размер|size|Ø|мм\)/.test(kl)) size = String(v);
else if (/максимальная|^2\.|boost/.test(kl) && /мощность|power/.test(kl)) boost = parseFlexibleNumber(v);
else if (/мощность|power/.test(kl) && !/подключени/.test(kl)) nom = parseFlexibleNumber(v);
});
if (type) { if (/bridge|мост/i.test(type)) bridgeAny = true; if (/вок|wok/i.test(type)) wokAny = true; if (/двухконтур|double/i.test(type)) expandCount++; }
const kw = n => String(Math.round((n / 1000) * 100) / 100);
if (nom != null) {
totalAny = true; totalW += (boost != null ? boost : nom);
if (boost != null) boostAny = true;
const val = kw(nom) + (boost != null ? ' / ' + kw(boost) : '');
if (map[p.canon + ', кВт'] == null) map[p.canon + ', кВт'] = val;
}
if (size != null && map[p.canon + ', см'] == null) map[p.canon + ', см'] = size;
});
if (totalAny && map['Общая мощность конфорок, кВт'] == null) map['Общая мощность конфорок, кВт'] = String(Math.round((totalW / 1000) * 100) / 100);
if (boostAny && map['Функция Booster'] == null) map['Функция Booster'] = 'да';
if (bridgeAny && map['Объединение конфорок (Bridge)'] == null) map['Объединение конфорок (Bridge)'] = 'да';
if (wokAny && map['Конфорка повышенной мощности'] == null) map['Конфорка повышенной мощности'] = 'wok';
if (zoneEntries.length && map['Зоны расширения'] == null) map['Зоны расширения'] = expandCount > 0 ? String(expandCount) : 'нет';
if (map['Размеры ниши, см'] == null) {
const hc = parseFlexibleNumber(getByNames(map, ['Мин. высота ниши']) || '');
const w = parseFlexibleNumber(getByNames(map, ['Мин. ширина ниши']) || '');
const d = parseFlexibleNumber(getByNames(map, ['Глубина (включая расстояние от стены)']) || '');
const parts = [];
if (hc != null && hc >= 20) parts.push(hc);
if (w != null) parts.push(w);
if (d != null) parts.push(d);
if (parts.length >= 2) map['Размеры ниши, см'] = parts.join(' x ');
}
const hIn = getByNames(map, ['Длина заливного шланга']), hOut = getByNames(map, ['Длина сливного шланга']);
if (hIn && hOut && map['Длина заливного / сливного шланга, см'] == null) map['Длина заливного / сливного шланга, см'] = parseFlexibleNumber(hIn) + ' / ' + parseFlexibleNumber(hOut);
const inst = getByNames(map, ['Установка']);
if (inst && /антисифон/.test(String(inst)) && map['Встроенный антисифон'] == null) map['Встроенный антисифон'] = 'да';
return map;
}
function enrichFromHeader(doc, map) {
const lis = Array.from(doc.querySelectorAll('li.product__advertisement-text, li.product__text')).map(li => textOf(li)).filter(Boolean);
let design = null, seriesNum = null;
lis.forEach(t => {
if (!design && !/:/.test(t) && !/pro ?wash/i.test(t) && !/^серия\s*\d/i.test(t)) design = t;
const sm = t.match(/^Серия\s*(\d+[A-Za-z]?)\b/i);
if (sm && !seriesNum) seriesNum = sm[1];
if (map['Установка'] == null) { const m = t.match(/^Установка\s*:\s*(.+)$/i); if (m) map['Установка'] = m[1].trim(); }
if (map['Максимальная загрузка'] == null) { const m = t.match(/^Максимальная загрузка\s*:\s*(.+)$/i); if (m) map['Максимальная загрузка'] = m[1].trim(); }
if (map['Количество программ'] == null) { const m = t.match(/^Количество программ\s*:\s*(\d+)/i); if (m) map['Количество программ'] = m[1]; }
if (map['Скорость отжима'] == null) { const m = t.match(/^(\d{3,4})\s*об/i); if (m) map['Скорость отжима'] = m[1] + ' об./мин.'; }
});
if (design) { if (map['Серия'] == null) map['Серия'] = design; if (map['Дизайн-линия'] == null) map['Дизайн-линия'] = design; }
if (seriesNum && map['Серия (номер)'] == null) map['Серия (номер)'] = 'Серия ' + seriesNum;
return map;
}
function parseOfficialHtml(html) {
const doc = new DOMParser().parseFromString(html, 'text/html');
const map = {};
doc.querySelectorAll('.accordeon__item').forEach(item => {
const titleEl = item.querySelector('.accordeon__item-title');
const textEl = item.querySelector('.accordeon__item-text');
if (titleEl && textEl) { const name = textOf(titleEl).trim(), val = textOf(textEl).trim(); if (name && val && map[name] == null) map[name] = val; }
});
doc.querySelectorAll('script[type="application/ld+json"]').forEach(sc => {
try {
const walk = o => {
if (Array.isArray(o)) { o.forEach(walk); return; }
if (o && typeof o === 'object') {
if (o.additionalProperty) walk(o.additionalProperty);
if (typeof o.name === 'string' && o.value != null && typeof o.value !== 'object') { const n = o.name.trim(); if (n && map[n] == null) map[n] = String(o.value); }
Object.values(o).forEach(walk);
}
};
walk(JSON.parse(sc.textContent || 'null'));
} catch (e) {}
});
enrichOfficial(map);
enrichFromHeader(doc, map);
const title = textOf(doc.querySelector('h1')) || doc.title || '';
return { specs: map, title };
}
function quickTitle(html) { const m = String(html || '').match(/<title[^>]*>([^<]*)<\/title>/i); return m ? m[1].trim() : ''; }
function findProductLinks(doc, model) {
const wanted = normModelKey(model), wantCore = modelCore(model);
const exact = [], loose = [];
doc.querySelectorAll('a[href]').forEach(a => {
try {
const href = a.getAttribute('href');
if (!href || href.startsWith('#')) return;
if (!/\/\d+\/?$/.test(href)) return;
const txt = (a.getAttribute('title') || '') + ' ' + a.textContent;
const m = extractModelText(txt);
if (!m) return;
const key = normModelKey(m);
const abs = href.startsWith('http') ? href : OFFICIAL_ORIGIN + (href.startsWith('/') ? href : '/' + href);
if (key === wanted) exact.push(abs);
else if (wantCore && modelCore(m) === wantCore) loose.push(abs);
} catch (e) {}
});
return { links: [...new Set(exact)].concat([...new Set(loose)]), exactCount: new Set(exact).size, looseCount: new Set(loose).size };
}
function numericProductLinks(doc) {
const out = [];
doc.querySelectorAll('a[href]').forEach(a => {
try { const href = a.getAttribute('href'); if (href && /\/(laundry|kitchen|dishcare|accessories|professional)\/.*\/\d+\/?$/i.test(href)) out.push(href.startsWith('http') ? href : OFFICIAL_ORIGIN + href); } catch (e) {}
});
return [...new Set(out)];
}
async function loadOfficial(model, onProgress) {
const attempts = [];
if (!model) return { notFound: true, specs: {}, error: 'no_model', attempts };
const wanted = normModelKey(model), wantCore = modelCore(model);
// Для OCSM8478GG используем прямую карточку: внутренний поиск ASKO может её не возвращать.
const directModelUrls = {
 OCSM8478GG: OFFICIAL_ORIGIN + '/kitchen/ovens/5-in-1/741110/'
};
const directUrl = directModelUrls[wanted] || '';
let cands = [];
if (directUrl) {
 cands = [directUrl];
 attempts.push({ u: 'direct-model-url', r: 'прямая карточка для ' + model });
} else {
 const searchUrl = OFFICIAL_ORIGIN + '/search/?q=' + encodeURIComponent(model);
 if (onProgress) onProgress('Поиск на ru.asko.com: «' + model + '»');
 let searchHtml = '';
 try { const res = await fetchWithRetry(searchUrl, 2); searchHtml = res.responseText || ''; }
 catch (e) { attempts.push({ u: 'search:' + model, r: 'ошибка: ' + (e.message || e) }); return { notFound: true, specs: {}, error: String(e.message || e), attempts, model }; }
 const sdoc = new DOMParser().parseFromString(searchHtml, 'text/html');
 const fr = findProductLinks(sdoc, model);
 cands = fr.links;
 attempts.push({ u: 'search:' + model, r: 'точных: ' + fr.exactCount + ', похожих: ' + fr.looseCount });
 if (!cands.length) { cands = numericProductLinks(sdoc).slice(0, 6); attempts.push({ u: 'search:fallback', r: 'числовых ссылок: ' + cands.length }); }
 if (!cands.length) return { notFound: true, specs: {}, error: 'not_found_in_search', attempts, model };
}
for (let i = 0; i < Math.min(cands.length, MAX_CANDIDATE_CHECKS); i++) {
const url = cands[i], short = url.replace(OFFICIAL_ORIGIN, '');
if (onProgress) onProgress('Проверяю карточку ' + (i + 1) + '/' + Math.min(cands.length, MAX_CANDIDATE_CHECKS) + ': ' + short);
try {
const res = await fetchWithRetry(url, 1);
const html = res.responseText || '';
const parsed = parseOfficialHtml(html);
const pageTitle = parsed.title || quickTitle(html);
const pageModel = extractModelText(pageTitle);
const pageKey = normModelKey(pageModel), pageCore = modelCore(pageModel);
if (pageCore && pageCore !== wantCore) { attempts.push({ u: short, r: 'другая модель: ' + (pageModel || '?') }); continue; }
if (pageKey && pageKey !== wanted && pageKey.indexOf(wanted) !== 0 && wanted.indexOf(pageKey) !== 0) { attempts.push({ u: short, r: 'другая модель: ' + (pageModel || '?') }); continue; }
const specCount = Object.keys(parsed.specs).length;
attempts.push({ u: short, r: 'полей: ' + specCount });
if (specCount < 3) continue;
parsed.url = url; parsed.model = model;
return { found: true, specs: parsed.specs, url: url, title: pageTitle, model: model, attempts, source: 'html' };
} catch (e) { attempts.push({ u: short, r: 'ошибка: ' + (e.message || e) }); }
}
return { notFound: true, specs: {}, error: 'no_matching_card', attempts, model };
}
/* ═══════════ ПРОГРАММЫ / ПРИЗНАКИ / ОБЩИЙ ПУЛ ═══════════ */
const PRG_KEYS = ['Основные программы', 'Специальные программы', 'Программы', 'Опции и режимы', 'Дополнительные функции', 'Дополнительные опции'];
const MODE_KEYS = ['Режимы стирки', 'Настройки', 'Система намачивания белья', 'Типы сушки', 'Программы сушки'];
const MODE_RULES = [
{id:'ov_trad', our:/^классический нагрев$/, off:/^нагрев снизу\+сверху$/},
{id:'ov_trad_fan', our:/классический нагрев \+ вентилятор/, off:/нагрев снизу\+сверху\+вентилятор/},
{id:'ov_bottom_fan', our:/нижний нагрев \+ вентиляционный/, off:/вент\. нагрев\+нагрев снизу/},
{id:'ov_bottom_grill', our:/^нижний нагрев \+ гриль$/, off:/^нагрев снизу\+гриль$/},
{id:'ov_bg_fan', our:/нижний нагрев \+ гриль \+ вентилятор/, off:/нагрев снизу\+гриль\+вентилятор/},
{id:'ov_grill', our:/^гриль большой площади$/, off:/^большой гриль/},
{id:'ov_grill_bottom', our:/^гриль большой площади \+ нагрев снизу$/, off:/^большой гриль\+нагрев с[рз]низу$/},
{id:'ov_grill_fan', our:/^гриль большой площади \+ вентилятор$/, off:/^большой гриль\+вентилятор/},
{id:'ov_grill_bf', our:/гриль большой площади \+ нагрев снизу \+ вентиляционный/, off:/большой гриль\+нагрев с[рз]низу\+вент/},
{id:'ov_conv', our:/объемный горячий воздух|конвекция \/ вентиляционный|горячий воздух \//, off:/^вент\. нагрев$/},
{id:'ov_eco', our:/экоприготовление|вентиляционный нагрев эко|горячий воздух эко/, off:/вент\. нагрев эко/},
{id:'ov_airfry', our:/интенсивное запекание \(airfry\)/, off:/интенсивное запекание airfry/},
{id:'ov_defrost', our:/^размораживание$/, off:/^разморозка/},
{id:'ov_preheat', our:/быстрый разогрев|быстрый нагрев духовки/, off:/^разогрев/},
{id:'ov_warmplate', our:/подогрев посуды \(warmplate\)|^подогрев посуды$/, off:/подогрев посуды/},
{id:'ov_staywarm', our:/подогрев блюд \(staywarm\)|поддержание температуры|разогрев горячим воздухом/, off:/поддержание температуры блюда/},
{id:'ov_dough', our:/подъем теста/, off:/подъем теста/},
{id:'ov_steril', our:/пастеризация|стерилизация/, off:/стерилизация/},
{id:'ov_can', our:/консервация|консервирование/, off:/консервирование/},
{id:'ov_dry', our:/^сушка$/, off:/^сушка/},
{id:'ov_sabbath', our:/шаббат/, off:/шаббат/},
{id:'ov_descale', our:/удалени\w* накипи|очистк\w* от накипи/, off:/очистк\w* от накипи|удален\w* накипи|descal/},
{id:'wm_cotton', our:/^хлопок$/, off:/^хлопок$/},
{id:'wm_mix', our:/микс\/синтетика/, off:/микс\/синтетика/},
{id:'wm_eco', our:/экономичная стирка|эко стирка 40|эко 40/, off:/эко 40|экологичн/},
{id:'wm_sport', our:/^спорт$/, off:/спорт/},
{id:'wm_quick', our:/^быстрая$/, off:/быстрый режим|быстр|quick|ускорен/},
{id:'wm_hypo_cotton', our:/гипоаллергенная хлопок/, off:/гипоаллергенная хлопок/},
{id:'wm_hypo_synth', our:/гипоаллергенная синтетика/, off:/гипоаллергенная синтетика/},
{id:'wm_rinse', our:/^полоскание$/, off:/полоскание/},
{id:'wm_spin_drain', our:/отжим и слив/, off:/отжим|слив/},
{id:'wm_clean', our:/очистка барабана/, off:/очистка барабана/},
{id:'wm_intensive', our:/интенсивная стирка/, off:/интенсивный режим|интенсивная/},
{id:'wm_soak', our:/пропитка|смягчение/, off:/пропитка/},
{id:'wm_night', our:/^ночная|^ночной|ночная программа|тихая/, off:/ночь|ночн|тих|silence/},
{id:'wm_steam_refresh', our:/освежение паром/, off:/освежение паром|программы с паром/},
{id:'wm_steam_disinfect', our:/дезинфекция паром/, off:/дезинфекция паром/},
{id:'wm_prowash', our:/профессиональная стирка|pro wash/, off:/pro ?wash/},
{id:'wm_express', our:/экспресс/, off:/экспресс/},
{id:'wm_white', our:/белое белье|стирка белого/, off:/белое белье|белый хлопок/},
{id:'wm_color', our:/цветное белье/, off:/цветное белье/},
{id:'wm_outdoor', our:/верхняя одежда/, off:/верхняя одежда/},
{id:'wm_delic', our:/деликатная стирка|деликатное белье/, off:/деликатное белье|деликатная стирка/},
{id:'wm_wool', our:/шерсть\/ручная|шерсть ручная|ручная стирка/, off:/стирка шерсти\/ручная стирка|шерсть\/ручная/},
{id:'wm_timed', our:/стирка по времени|^по времени$/, off:/стирка по времени|по времени/},
{id:'dw_intens', our:/^интенсивная$/, off:/^интенсивная$/},
{id:'dw_quick', our:/^быстрая/, off:/быстр|quick|schnell|kurz|ускорен/},
{id:'dw_eco', our:/^эко$|^экономичная$/, off:/экологичн|^эко$/},
{id:'dw_daily', our:/^ежедневная$/, off:/^ежедневная$/},
{id:'dw_sani', our:/гигиенич|гигиена|sani/, off:/гигиен|hygiene|sani/},
{id:'dw_prerinse', our:/предварительное ополаскивание/, off:/предварительное ополаскивание/},
{id:'dw_odor', our:/удаление запахов/, off:/удаление запахов/},
{id:'dw_self', our:/^самоочистка$/, off:/самоочист|очистка машины/},
{id:'dw_glass', our:/^стекло|crystal/, off:/стекл|glass|crystal|деликат/},
{id:'dw_auto', our:/^автоматическая$/, off:/авто|auto/},
{id:'dw_night', our:/^ночная$/, off:/ночь|ночн|тих/}
];
const PRESENCE_RULES = [
{ id: 'dm_residual', our: /регулировка остаточной влажности|остаточная влажность/, need: /степень высушиван|остаточн[а-я]* влажност|уровень сушк|drying level|residual moisture/i },
{ id: 'dm_time_dry', our: /сушка по времени/, need: /сушка по времени|по сенсору или по времени|timed? dry/i },
{ id: 'dm_lowtemp', our: /сушка при пониженной температуре|деликатная сушка/, need: /пониженной температуре|low temp/i },
{ id: 'dm_anti_crease', our: /антисминани/, need: /антисминани|anti ?crease|wrinkle/i },
{ id: 'dm_steam_smooth', our: /разглаживание паром|разглаживание складок/, need: /программы с паром|разглаживание складок/i },
{ id: 'dm_steam_refresh', our: /освежение паром/, need: /освежение паром|программы с паром/i },
{ id: 'dm_disinfect', our: /режим дезинфекции|дезинфекция паром/, need: /режим дезинфекции|дезинфекц/i },
{ id: 'delay_presence', our: /таймер отсрочки старта|отложенный старт|отсрочка старта/, need: /отсрочка старта|отложенный старт|delay start/i },
{ id: 'dm_load_volume', our: /регулировка объема загрузки|объем загрузки/, need: /объем загрузки/i }
];
function grabItems(offMap, keys) {
const items = [];
keys.forEach(k => { const v = getByNames(offMap, [k]); if (v) splitOfficialList(v).forEach(t => items.push({ raw: t, n: normName(t), key: k })); });
return items;
}
/* точные алиасы программ + подсветка совпавшего пункта */
function programRows(oursMap, offMap, used) {
const lists = [];
PRG_KEYS.concat(MODE_KEYS).forEach(k => { const v = getByNames(offMap, [k]); if (v) lists.push({ key: k, items: splitOfficialList(v).map(t => ({ raw: t, n: normName(t) })) }); });
const all = [];
lists.forEach(l => l.items.forEach(it => all.push({ key: l.key, raw: it.raw, n: it.n })));
if (!all.length) return [];
const rows = [];
MODE_RULES.forEach(r => {
const ourKey = Object.keys(oursMap).find(k => !used.has(k) && r.our.test(normName(k)) && (isYesValue(oursMap[k]) || isNoValue(oursMap[k])));
if (!ourKey) return;
used.add(ourKey);
const oursYes = isYesValue(oursMap[ourKey]);
const marks = all.map(it => ({ text: it.raw, key: it.key, ok: r.off.test(it.n) }));
const hit = marks.find(m => m.ok);
let status, off, offDisplay, notes;
if (hit) { status = oursYes ? 'ok' : 'diff'; off = hit.text; offDisplay = hit.key + ': ' + hit.text; notes = ['найдено в списке «' + hit.key + '»']; }
else { status = oursYes ? 'notfound' : 'ok'; off = ''; offDisplay = 'нет на оф, не нашёл'; notes = ['не найдено в списках оф. сайта']; }
rows.push({ id: 'prog:' + r.id, name: ourKey, ours: oursMap[ourKey], off, offDisplay, notes, status, items: null,
offList: { key: hit ? hit.key : (lists[0] ? lists[0].key : ''), items: marks.map(m => ({ text: m.text, ok: m.ok })) } });
});
return rows;
}
function extraPresenceRows(oursMap, offMap, used) {
const rows = [];
PRESENCE_RULES.forEach(r => {
const ourKey = Object.keys(oursMap).find(k => !used.has(k) && r.our.test(normName(k)) && (isYesValue(oursMap[k]) || isNoValue(oursMap[k])));
if (!ourKey) return;
used.add(ourKey);
const hit = findOfficialSnippet(offMap, r.need);
const found = !!hit;
const oursYes = isYesValue(oursMap[ourKey]);
rows.push({ id: 'x:' + r.id, name: ourKey, ours: oursMap[ourKey], off: hit ? hit.val : '', offDisplay: hit ? (hit.key + ': ' + hit.val) : 'нет на оф, не нашёл', notes: [found ? 'найдено в списках оф. сайта' : 'не найдено в списках оф. сайта'], status: found ? (oursYes ? 'ok' : 'diff') : (oursYes ? 'notfound' : 'ok'), items: null });
});
return rows;
}
function findOfficialSnippet(offMap, needRe) {
for (const [k, v] of Object.entries(offMap || {})) {
if (needRe.test(normName(k))) return { key: k, val: v };
if (needRe.test(normName(v))) {
const parts = splitOfficialList(v);
const hit = parts.find(p => needRe.test(normName(p)));
return { key: k, val: hit || v };
}
}
return null;
}
/* ВОССТАНОВЛЕНО v2.9.0: fallback по токенам нашего имени во всех значениях оф. */
const OFF_POOL_KEY_RE = /настройки|дополнительные опции|дополнительные функции|опции и режимы|типы сушки|программы сушки|специальные программы|основные программы|программы|режимы стирки|режимы|функции|технологии|свойства и опции|безопасность и уход|управление|конструкция и исполнение|система очистки|система мойки|особенности|приборы в комплекте|комплектация|установка/;
function buildOffPool(offMap) {
const items = [], keys = [];
Object.entries(offMap || {}).forEach(([k, v]) => {
const kn = normName(k), vs = String(v == null ? '' : v);
keys.push({ key: k, val: vs, n: kn });
const looksList = /\s\/\s|\/\s|\s\/|;\s|\n|,\s/.test(vs);
if ((OFF_POOL_KEY_RE.test(kn) || looksList) && !isYesValue(vs) && !isNoValue(vs) && vs.length > 3) {
splitOfficialList(vs).forEach(t => items.push({ raw: t, n: normName(t), key: k }));
}
});
return { items, keys };
}
function genericFeatureRows(oursMap, offMap, used) {
const pool = buildOffPool(offMap);
if (!pool.items.length && !pool.keys.length) return [];
const rows = [];
Object.keys(oursMap).forEach(k => {
if (used.has(k)) return;
const nk = normName(k);
if (nk.length < 5 || findFieldByName(k)) return;
if (/,\s*(см|мм|кг|л|квт|вт|гц|дб|шт|мес|бар)\b/.test(nk)) return;
const val = String(oursMap[k] == null ? '' : oursMap[k]).trim();
if (!val) return;
let hit = pool.items.find(it => it.n === nk)
|| pool.items.find(it => it.n.length >= 6 && (it.n.includes(nk) || nk.includes(it.n)))
|| pool.items.find(it => itemSimilar(nk, it.n));
let offText = null, offHas = false, offKey = '';
if (hit) { offText = hit.raw; offHas = true; offKey = hit.key; }
else {
const kh = pool.keys.find(x => x.n === nk) || pool.keys.find(x => x.n.length >= 6 && (x.n.includes(nk) || nk.includes(x.n)));
if (kh) { offText = kh.val; offHas = kh.val !== '' && !isNoValue(kh.val); offKey = kh.key; }
}
if (offText == null && (isYesValue(val) || /^(полн|автомат|конденс|слайдер|скрыт|больш|усилен|электрон|цветн|супер|нержавеющ)/i.test(val))) {
const tk = nk.replace(/\(.*?\)/g, '').split(/\s+/).filter(t => t.length > 3).map(stemRu);
if (tk.length) {
const found = Object.entries(offMap).find(([kk, vv]) => { const t = normName(kk + ' ' + vv); return tk.every(x => t.includes(x)); });
if (found) { offText = found[1]; offHas = !isNoValue(found[1]); offKey = found[0]; }
}
}
if (offText == null) return;
used.add(k);
const ourHas = !isNoValue(val);
rows.push({ id: 'feat:' + nk, name: k, ours: val, off: offHas ? offText : '', offDisplay: offHas ? (offKey + ': ' + offText) : 'нет на оф, не нашёл', notes: ['признак найден по названию нашего поля в списках/полях оф. сайта'], status: offHas ? (ourHas ? 'ok' : 'diff') : (ourHas ? 'notfound' : 'ok'), items: null });
});
return rows;
}
function dedupeRows(all) {
const rank = { ok: 0, partial: 1, notfound: 2, diff: 3, only_ours: 4, only_off: 4, only_one: 5 };
const rv = s => (rank[s] === undefined ? 9 : rank[s]);
const byName = new Map();
all.forEach(r => { const k = normName(r.name); const prev = byName.get(k); if (!prev || rv(r.status) < rv(prev.status)) byName.set(k, r); });
return [...byName.values()];
}
function compareSpecs(oursMap, offMap) {
const rows = [];
const used = new Set();
const presRows = extraPresenceRows(oursMap, offMap, used);
const progRows = programRows(oursMap, offMap, used);
const featRows = genericFeatureRows(oursMap, offMap, used);
const usedNorm = new Set([...used].map(normName));
SPEC_FIELDS.forEach(field => {
const ourKey = (function () { for (const n of field.namesOurs) { const hit = Object.keys(oursMap).find(k => normName(k) === normName(n)); if (hit && oursMap[hit] != null && oursMap[hit] !== '') return hit; } return null; })();
if (ourKey && usedNorm.has(normName(ourKey))) return;
const oursVal = ourKey ? oursMap[ourKey] : null;
if (oursVal == null) return;
let offVal = getByNames(offMap, field.namesOff.concat(field.namesOurs));
if (field.id === 'hob_center_power') {
const centerPower = getByNames(offMap, ['Мощность центральной зоны']);
const centerMaxPower = getByNames(offMap, ['Максимальная мощность центральной зоны']);
if (centerPower != null && centerMaxPower != null) offVal = String(centerPower) + ' / ' + String(centerMaxPower);
}
if (field.id === 'coffee_containers' || field.id === 'fridge_text_alarm') {
const found = field.namesOff.map(n => { const k = Object.keys(offMap).find(x => normName(x) === normName(n)); return k ? { key: k, value: offMap[k] } : null; });
offVal = found.every(Boolean) ? found.map(x => x.key + ': ' + x.value).join(' | ') : null;
}
const rowName = ourKey || field.namesOurs[0];
const offNameHit = field.namesOff.concat(field.namesOurs).find(n => Object.keys(offMap).some(k => normName(k) === normName(n))) || field.namesOff[0] || '';
const fmt = formatOfficialDisplay(field, offVal, offNameHit);
let status = 'only_one';
let items = null;
let notes = fmt.notes;
if ((field.id === 'wm_leak' || field.id === 'dw_leak')) {
const leakEntries = Object.entries(offMap || {}).filter(([k]) => /протеч|aqua ?safe|aqua ?stop|aquasafe/i.test(normName(k)));
if (leakEntries.length) {
const combined = leakEntries.map(([k, v]) => k + ': ' + v).join('; ');
rows.push({ id: field.id, name: rowName, ours: oursVal, off: combined, offDisplay: combined, notes: ['точное сравнение отключено: у нас значения не унифицированы; оф. сайт подтверждает наличие защиты — сверьте вручную'], status: isNoValue(oursVal) ? 'diff' : 'partial', items: null });
return;
}
rows.push({ id: field.id, name: rowName, ours: oursVal, off: null, offDisplay: '—', notes: ['на оф. сайте защита от протечек не найдена'], status: isNoValue(oursVal) ? 'ok' : 'only_ours', items: null });
return;
}
if (offVal == null) {
rows.push({ id: field.id, name: rowName, ours: oursVal, off: null, offDisplay: '—', notes: ['оф. сайт не публикует это поле'], status: 'only_ours', items: null });
return;
}
if (field.id === 'coffee_containers' || field.id === 'fridge_text_alarm') {
const allFound = field.namesOff.every(n => Object.keys(offMap).some(k => normName(k) === normName(n)));
status = allFound ? 'ok' : 'diff';
notes = allFound ? ['все составные официальные характеристики найдены; значения не сравниваются'] : ['найдены не все составляющие официальные характеристики'];
} else if (LONG_LIST_IDS.has(field.id)) {
const lr = compareLongLists(oursVal, offVal);
status = lr.status || 'only_ours';
items = lr.items;
} else {
const r = valuesEqual(oursVal, offVal, field);
status = r === null ? (isNoValue(oursVal) === isNoValue(offVal) ? 'ok' : 'diff') : (r ? 'ok' : 'diff');
}
rows.push({ id: field.id, name: rowName, ours: oursVal, off: offVal, offDisplay: fmt.display || offVal, notes, status, items });
});
return dedupeRows(rows.concat(presRows, progRows, featRows));
}
/* ═══════════ UI ═══════════ */
function escapeHtml(s) { return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function copyText(s) { try { GM_setClipboard(s, 'text'); } catch (e) { navigator.clipboard && navigator.clipboard.writeText(s); } }
function miniIcon(status) { return status === 'diff' ? '❌' : (status === 'ok' ? '✔️' : (status === 'partial' ? '⚠️' : '❕')); }
function statusTitle(status) { return status === 'diff' ? 'Расхождение' : (status === 'ok' ? 'Совпадает' : (status === 'partial' ? 'Частичное совпадение: часть пунктов отличается' : (status === 'notfound' ? 'Нет на оф. сайте, не нашёл' : 'Только с одной стороны'))); }
function statusLabel(status) {
switch (status) {
case 'ok': return 'совпало';
case 'diff': return 'расхождение';
case 'partial': return 'частично';
case 'notfound': return 'нет на оф, не нашёл';
case 'only_ours': return 'только у нас';
case 'only_off': return 'только оф.';
default: return status || '';
}
}
function marksHtml(marks) { return (marks || []).map(m => '<div class="ak-li ' + (m.ok ? 'ak-li-ok' : 'ak-li-diff') + '">' + (m.ok ? '✅' : '❌') + ' ' + escapeHtml(m.text) + '</div>').join(''); }
function offListHtml(rec) {
if (!rec.offList || !rec.offList.items || !rec.offList.items.length) return null;
return '<div class="ak-offlist-hint">Список оф. сайта · ' + escapeHtml(rec.offList.key || '') + ' · совпавший подсвечен</div>' +
rec.offList.items.map(m => '<div class="ak-li ' + (m.ok ? 'ak-li-ok' : 'ak-li-dim') + '">' + (m.ok ? '✅' : '·') + ' ' + escapeHtml(m.text) + '</div>').join('');
}
function csvEscape(v) { const s = String(v == null ? '' : v).replace(/[\r\n]+/g, ' / ').replace(/"/g, '""'); return '"' + s + '"'; }
function flattenItemsForCsv(marks) { if (!marks || !marks.length) return ''; return marks.map(m => (m.ok ? '✅' : '❌') + ' ' + m.text).join(' | '); }
function buildCsvRows(entries) {
const header = ['URL', 'Модель', 'Название товара', 'Поле', 'У нас', 'Оф. сайт', 'Статус', 'Заметки'];
const rows = [header.map(csvEscape).join(';')];
entries.forEach(e => {
const offText = e.rec.items ? flattenItemsForCsv(e.rec.items.off) : (e.rec.offDisplay || e.rec.off || '');
const oursText = e.rec.items ? flattenItemsForCsv(e.rec.items.ours) : (e.rec.ours || '');
const notes = (e.rec.notes || []).join(' | ');
rows.push([e.url, e.model, e.title, e.rec.name, oursText, offText, statusLabel(e.rec.status), notes].map(csvEscape).join(';'));
});
return rows.join('\r\n');
}
function downloadCsvText(text, filename) {
const blob = new Blob(['\ufeff' + text], { type: 'text/csv;charset=utf-8' });
const a = document.createElement('a');
a.href = URL.createObjectURL(blob); a.download = filename;
document.body.appendChild(a); a.click(); a.remove();
setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function safeFilename(s) { return String(s || 'report').replace(/[^\wА-Яа-я\-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80) || 'report'; }
function downloadProductCsv() {
if (!lastReport || lastReport.type !== 'product') return;
const entries = lastReport.rows.map(r => ({ url: location.href, model: lastReport.model || '', title: lastReport.title || '', rec: r }));
downloadCsvText(buildCsvRows(entries), 'asko-spec-' + safeFilename(lastReport.model || lastReport.title) + '.csv');
toast('CSV скачан');
}
function downloadCompareCsv() {
if (!lastReport || lastReport.type !== 'compare') return;
const entries = [];
lastReport.items.forEach(it => { (it.rows || []).forEach(r => { entries.push({ url: it.href || location.href, model: it.model || '', title: it.title || '', rec: r }); }); });
downloadCsvText(buildCsvRows(entries), 'asko-compare-' + new Date().toISOString().slice(0, 10) + '.csv');
toast('CSV скачан');
}
GM_addStyle(`
#ak-root{position:fixed;inset:0;z-index:2147483640;pointer-events:none;color:#dff4f6;font-family:'Segoe UI',system-ui,Arial,sans-serif;font-size:13px;line-height:1.45}
:where(#ak-root *){box-sizing:border-box;margin:0;padding:0;font-family:inherit;line-height:inherit}
#ak-toggle{pointer-events:auto;position:fixed;right:18px;bottom:18px;display:flex;align-items:center;gap:10px;background:linear-gradient(135deg,#0d2530,#0a1e26);border:1px solid #1b4152;color:#dff4f6;padding:11px 18px;border-radius:999px;cursor:pointer;font-size:13px;font-weight:700;box-shadow:0 8px 28px rgba(0,0,0,.5)}
#ak-toggle .led{width:9px;height:9px;border-radius:50%;background:#4d7482}
#ak-toggle.ok .led{background:#3ddc84}#ak-toggle.diff .led{background:#ff5d5d}#ak-toggle.partial .led{background:#ffb020}#ak-toggle.wait .led{background:#ffb020;animation:akp 1s infinite}#ak-toggle.nf .led{background:#7fa8b4}
@keyframes akp{50%{opacity:.3}}
#ak-panel{pointer-events:auto;position:fixed;right:16px;bottom:70px;width:min(700px,calc(100vw - 24px));max-height:min(86vh,860px);display:none;flex-direction:column;background:linear-gradient(180deg,#0a1e26,#06141a);border:1px solid #1b4152;border-radius:18px;overflow:hidden;box-shadow:0 30px 80px rgba(0,0,0,.6)}
#ak-panel.open{display:flex}
#ak-head{display:flex;align-items:center;gap:9px;padding:13px 15px;border-bottom:1px solid #1b4152;flex-wrap:wrap;background:linear-gradient(90deg,rgba(0,194,199,.14),transparent 70%)}
#ak-head .logo{width:32px;height:32px;border-radius:9px;background:linear-gradient(135deg,#00c2c7,#007a8a);display:flex;align-items:center;justify-content:center;font-weight:900;color:#04222b;font-size:14px}
#ak-head b{font-size:13.5px;letter-spacing:.06em;text-transform:uppercase}
#ak-head .ver{font-size:10px;color:#7fa8b3;border:1px solid #1b4152;padding:3px 8px;border-radius:999px}
#ak-head .st{margin-left:auto;font-size:11px;font-weight:700;padding:5px 11px;border-radius:999px;border:1px solid #1b4152;color:#7fa8b3}
#ak-head .st.ok{color:#3ddc84;border-color:#3ddc84}#ak-head .st.diff{color:#ff5d5d;border-color:#ff5d5d}#ak-head .st.partial{color:#ffb020;border-color:#ffb020}#ak-head .st.nf{color:#9fc3cd;border-color:#33566b}
.ak-hbtn{background:#0d2530;border:1px solid #1b4152;color:#7fa8b3;border-radius:999px;padding:6px 12px;font-size:11px;font-weight:700;cursor:pointer}
.ak-hbtn.on{color:#04222b;background:#00c2c7;border-color:#00c2c7}
#ak-close{background:#0d2530;border:1px solid #1b4152;color:#7fa8b3;width:32px;height:32px;border-radius:9px;cursor:pointer;font-size:14px}
#ak-body{overflow-y:auto;padding:16px;flex:1}
#ak-body::-webkit-scrollbar,.ak-scroll::-webkit-scrollbar{width:10px}
#ak-body::-webkit-scrollbar-track,.ak-scroll::-webkit-scrollbar-track{background:#06141a}
#ak-body::-webkit-scrollbar-thumb,.ak-scroll::-webkit-scrollbar-thumb{background:linear-gradient(#00c2c7,#007a8a);border-radius:99px;border:2px solid #06141a}
.ak-meta{font-size:11.5px;color:#7fa8b3;margin-bottom:10px}.ak-meta b{color:#dff4f6}
.ak-meta a{color:#38e1ff;text-decoration:none}.ak-meta a:hover{text-decoration:underline}
.ak-chips{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px}
.ak-chip{display:inline-flex;gap:6px;font-size:11px;font-weight:700;padding:7px 13px;border-radius:999px;background:#0d2530;border:1px solid #1b4152;color:#9fc3cd}
.ak-chip.diff{background:rgba(255,93,93,.14);border-color:rgba(255,93,93,.55);color:#ff9d9d}
.ak-chip.ok{background:rgba(61,220,132,.12);border-color:rgba(61,220,132,.5);color:#8ce8b4}
.ak-chip.partial{background:rgba(255,176,32,.12);border-color:rgba(255,176,32,.5);color:#ffd58a}
.ak-chip.nf{background:rgba(127,168,179,.12);border-color:rgba(127,168,179,.45);color:#9fc3cd}
.ak-src{border:1px solid #1b4152;border-radius:14px;overflow:hidden;margin-bottom:14px;background:rgba(6,20,26,.5)}
.ak-src-head{background:linear-gradient(90deg,#11303c,#0d2530);padding:12px 15px;font-size:12px;font-weight:700;display:flex;justify-content:space-between;gap:10px;align-items:center;border-bottom:1px solid #1b4152}
.ak-src-head a{color:#38e1ff;font-size:10.5px;text-decoration:none;padding:4px 9px;border:1px solid rgba(56,225,255,.3);border-radius:999px}
.ak-table{width:100%;border-collapse:collapse;font-size:11.5px}
.ak-table th{background:#0d2530;color:#7fa8b3;text-align:left;padding:9px 12px;font-size:10px;text-transform:uppercase}
.ak-table td{padding:10px 12px;border-top:1px solid #11303c;vertical-align:top;word-break:break-word}
.ak-table tr.diff td{background:rgba(255,93,93,.07)}.ak-table tr.partial td{background:rgba(255,176,32,.06)}.ak-table tr.nf td{background:rgba(127,168,179,.05)}
.ak-table td.f{color:#fff;font-weight:600;width:28%}
.ak-show{background:#0d2530;border:1px solid #1b4152;border-radius:9px;padding:6px 10px;cursor:pointer;font-size:12px}
.ak-show.diff{color:#ff5d5d;border-color:rgba(255,93,93,.5)}.ak-show.partial{color:#ffb020;border-color:rgba(255,176,32,.5)}.ak-show.ok{color:#3ddc84;border-color:rgba(61,220,132,.5)}.ak-show.notfound{color:#7fa8b3;border-color:#33566b}
.ak-empty{padding:20px 16px;text-align:center;color:#8ce8b4;font-size:12px}
.ak-warn{background:rgba(255,176,32,.1);border:1px solid rgba(255,176,32,.4);border-radius:10px;padding:12px 14px;font-size:11.5px;color:#ffd58a;margin-bottom:12px}
.ak-err{background:rgba(255,93,93,.1);border:1px solid rgba(255,93,93,.5);border-radius:10px;padding:12px 14px;font-size:11.5px;color:#ffb4b4;margin-bottom:12px;white-space:pre-line;font-family:ui-monospace,Consolas,monospace}
.ak-btn{display:inline-flex;gap:7px;background:linear-gradient(135deg,#00c2c7,#0090a0);color:#04222b;border:0;border-radius:10px;padding:10px 17px;font-size:12px;font-weight:800;cursor:pointer}
.ak-btn.ghost{background:#0d2530;color:#dff4f6;border:1px solid #1b4152}
.ak-actions{display:flex;gap:9px;flex-wrap:wrap;margin-top:10px}
.ak-pop{position:absolute;z-index:2147483647;width:min(470px,calc(100vw - 24px));background:#0d2530;border:1px solid #1b4152;border-radius:14px;box-shadow:0 16px 40px rgba(0,0,0,.55);padding:16px;font-size:12px;max-height:82vh;overflow-y:auto;color:#9fc3cd}
.ak-pop b{color:#dff4f6}
.ak-pop .lbl{color:#7fa8b3;font-size:10px;text-transform:uppercase;margin-top:11px;font-weight:700}
.ak-pop .val{margin-top:5px;padding:9px 11px;background:#06141a;border-radius:8px;border-left:3px solid #00c2c7;word-break:break-word;white-space:pre-line;color:#dff4f6}
.ak-pop .verdict{margin-top:13px;padding:11px 12px;border-radius:10px;font-size:11.5px}
.ak-pop .verdict.ok{background:rgba(61,220,132,.12);color:#8ce8b4}.ak-pop .verdict.diff{background:rgba(255,93,93,.12);color:#ff9d9d}
.ak-pop .verdict.partial{background:rgba(255,176,32,.12);color:#ffd58a}.ak-pop .verdict.only_one{background:rgba(127,168,179,.1);color:#9fc3cd}
.ak-pop .verdict.notfound{background:rgba(127,168,179,.12);color:#9fc3cd}
.ak-pop .note{color:#7fa8b3;font-size:10.5px;margin-top:6px}
.ak-pop .act{display:flex;gap:7px;margin-top:14px;flex-wrap:wrap}
.ak-pop button{font-size:11px;padding:7px 12px;border-radius:8px;border:1px solid #1b4152;background:#00c2c7;color:#04222b;cursor:pointer;font-weight:700}
.ak-pop button.sec{background:#06141a;color:#dff4f6}
.ak-li{margin:3px 0;padding:5px 8px;border-radius:5px;font-size:11.5px;white-space:pre-line;font-weight:600}
.ak-li-ok{background:rgba(61,220,132,.18);color:#b6f2d2;border-left:3px solid #3ddc84}
.ak-li-diff{background:rgba(255,93,93,.18);color:#ffc4c4;border-left:3px solid #ff5d5d}
.ak-li-dim{opacity:.55;background:rgba(127,168,179,.07);color:#7fa8b4;border-left:3px solid #33566b}
.ak-offlist-hint{font-size:9.5px;color:#7fa8b3;margin:6px 0 4px;text-transform:uppercase;letter-spacing:.06em;font-weight:800}
.ak-hit{color:#8ce8b4;font-weight:700}
.ak-sub{display:block;color:#5f8794;font-size:10px;margin-top:2px}
.ak-nftxt{color:#7fa8b3;font-style:italic}
.ak-inline{display:inline-flex;align-items:center;gap:5px;margin-left:8px;padding:4px 11px;border-radius:999px;font-size:10px;font-weight:700;cursor:pointer;border:1px solid;vertical-align:middle;background:#fff;flex:0 0 auto;width:auto;max-width:max-content}
.ak-st-ok{color:#15803d;border-color:#bbf7d0;background:#f0fdf4}
.ak-st-diff{color:#b91c1c;border-color:#fecaca;background:#fef2f2}
.ak-st-partial{color:#b45309;border-color:#fde68a;background:#fffbeb}
.ak-st-notfound{color:#475569;border-color:#cbd5e1;background:#f1f5f9}
.ak-row-ok .characteristics__property{background:rgba(21,128,61,.06)!important;box-shadow:inset 3px 0 0 #22c55e}
.ak-row-diff .characteristics__property{background:rgba(185,28,28,.06)!important;box-shadow:inset 3px 0 0 #ef4444}
.ak-row-partial .characteristics__property{background:rgba(180,83,9,.06)!important;box-shadow:inset 3px 0 0 #f59e0b}
.ak-row-notfound .characteristics__property{background:rgba(100,116,139,.08)!important;box-shadow:inset 3px 0 0 #64748b}
.ak-cell-ok{background:rgba(21,128,61,.07)!important;box-shadow:inset 3px 0 0 #22c55e}
.ak-cell-diff{background:rgba(185,28,28,.07)!important;box-shadow:inset 3px 0 0 #ef4444}
.ak-cell-partial{background:rgba(180,83,9,.07)!important;box-shadow:inset 3px 0 0 #f59e0b}
.ak-cell-notfound{background:rgba(100,116,139,.08)!important;box-shadow:inset 3px 0 0 #64748b}
li.ak-page-li,.ak-page-li{display:block;margin:3px 0;padding:4px 9px;border-radius:6px;font-size:12px;font-weight:600;line-height:1.35;list-style:none}
li.ak-page-ok,.ak-page-ok{background:#dff3e6!important;color:#0b5c33!important;border-left:3px solid #16a34a;box-shadow:none}
li.ak-page-diff,.ak-page-diff{background:#fbdcdc!important;color:#8f1410!important;border-left:3px solid #dc2626;box-shadow:none}
li.ak-page-nf,.ak-page-nf{background:#e8eef2!important;color:#475569!important;border-left:3px solid #64748b;box-shadow:none}
.ak-marks{margin-top:5px}
#ak-toast{pointer-events:auto;position:fixed;left:50%;bottom:26px;transform:translateX(-50%) translateY(16px);background:#0d2530;border:1px solid #00c2c7;color:#dff4f6;padding:12px 20px;border-radius:12px;font-size:13px;font-weight:600;opacity:0;visibility:hidden;transition:.25s;z-index:2147483647}
#ak-toast.show{opacity:1;visibility:visible;transform:translateX(-50%)}
`);
const root = document.createElement('div');
root.id = 'ak-root';
root.innerHTML = '<button id="ak-toggle"><span class="led"></span><span id="ak-ttxt">Сверка ASKO v' + SCRIPT_VERSION + '</span></button>' +
'<div id="ak-panel"><div id="ak-head"><div class="logo">A</div><b>Asko&nbsp;Сверка</b><span class="ver">v' + SCRIPT_VERSION + '</span>' +
'<button id="ak-run" class="ak-hbtn on">Запустить</button>' +
'<span class="st" id="ak-st">idle</span><button id="ak-close">✕</button></div><div id="ak-body"><div class="ak-meta">Нажмите «Запустить» для проверки.</div></div></div>' +
'<div id="ak-toast"></div>';
document.body.appendChild(root);
const $ = id => document.getElementById(id);
const body = $('ak-body');
let lastReport = null, panelPops = [], toastT = null, watchdog = null, busyFlag = false;
$('ak-run').onclick = () => { lastReport = null; runNow(); };
$('ak-toggle').onclick = () => { $('ak-panel').classList.toggle('open'); };
$('ak-close').onclick = () => $('ak-panel').classList.remove('open');
function toast(m) { const t = $('ak-toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2800); }
function setSt(cls, txt) { $('ak-st').className = 'st ' + cls; $('ak-st').textContent = txt; $('ak-toggle').className = cls; $('ak-ttxt').textContent = txt; }
function setBody(h) { body.innerHTML = h; }
function showError(msg) {
busyFlag = false; clearInterval(watchdog);
setSt('diff', 'Ошибка');
setBody('<div class="ak-err">⚠ Сбой сверки:\n' + escapeHtml(msg) + '</div><div class="ak-actions"><button class="ak-btn" id="ak-retry">Повторить</button></div>');
const r = $('ak-retry'); if (r) r.onclick = () => { lastReport = null; runNow(); };
$('ak-panel').classList.add('open');
}
function guard(fn, label) { try { return fn(); } catch (e) { showError(label + ': ' + (e && e.message ? e.message : String(e))); return null; } }
function closePop() { document.querySelectorAll('.ak-pop').forEach(n => n.remove()); }
function makeInline(rec) {
const b = document.createElement('button'); b.type = 'button';
b.className = 'ak-inline ak-st-' + rec.status;
b.textContent = rec.status === 'diff' ? '❌ оф.' : rec.status === 'ok' ? '✔️ оф.' : rec.status === 'partial' ? '⚠️ оф.' : rec.status === 'notfound' ? '❕ оф.' : '· оф.';
b.title = statusTitle(rec.status);
b.onclick = e => { e.preventDefault(); e.stopPropagation(); showPop(b, rec); };
return b;
}
function showPop(anchor, rec) {
closePop();
const p = document.createElement('div'); p.className = 'ak-pop ak-scroll';
const vt = statusTitle(rec.status);
const oursBlock = rec.items ? marksHtml(rec.items.ours) : escapeHtml(rec.ours == null ? '—' : rec.ours);
const listHtml = offListHtml(rec);
const offBlock = listHtml ? listHtml : (rec.items ? marksHtml(rec.items.off) : escapeHtml(rec.offDisplay || rec.off || '—'));
p.innerHTML = '<b>' + escapeHtml(rec.name) + '</b>' +
'<div class="lbl">У нас</div><div class="val">' + oursBlock + '</div>' +
'<div class="lbl">Оф. сайт</div><div class="val">' + offBlock + '</div>' +
'<div class="verdict ' + rec.status + '"><b>' + vt + '</b>' + ((rec.notes || []).length ? '<br>' + rec.notes.map(escapeHtml).join('<br>') : '') + '</div>' +
'<div class="act"><button class="cp">Копировать оф.</button><button class="sec cl">Закрыть</button></div>';
document.body.appendChild(p);
const r = anchor.getBoundingClientRect();
p.style.left = Math.min(innerWidth - 480, Math.max(8, r.left + scrollX)) + 'px';
p.style.top = Math.min(r.bottom + scrollY + 8, scrollY + innerHeight - 430) + 'px';
p.querySelector('.cp').onclick = () => { copyText(rec.items ? rec.items.off.map(m => m.text).join('\n') : (rec.offDisplay || rec.off)); p.querySelector('.cp').textContent = 'Скопировано ✓'; };
p.querySelector('.cl').onclick = closePop;
}
document.addEventListener('click', e => { if (!e.target.closest('.ak-pop,.ak-show,.ak-inline')) closePop(); });
window.addEventListener('keydown', e => { if (e.key === 'Escape') closePop(); });
function offCellHtml(r) {
if (r.offList) {
if (r.status === 'ok' || r.status === 'diff') return '<span class="ak-hit">✅ ' + escapeHtml(r.off || '') + '</span><span class="ak-sub">совпавший пункт списка оф. (в попапе — весь список с подсветкой)</span>';
return '<span class="ak-nftxt">нет на оф, не нашёл</span><span class="ak-sub">в попапе — весь список оф., совпадений нет</span>';
}
if (r.items) return marksHtml(r.items.off);
return escapeHtml(r.offDisplay || r.off || '—');
}
function rowsTableHtml(rows) {
const probs = rows.filter(r => r.status === 'diff' || r.status === 'partial' || r.status === 'notfound');
if (!probs.length) return '<div class="ak-empty">Расхождений не найдено ✔</div>';
const trs = probs.map(r => {
const i = panelPops.length; panelPops.push(r);
const oursCell = r.items ? marksHtml(r.items.ours) : escapeHtml(r.ours || '—');
return '<tr class="' + (r.status === 'notfound' ? 'nf' : r.status) + '"><td class="f">' + escapeHtml(r.name) + '</td><td>' + oursCell + '</td><td>' + offCellHtml(r) + '</td><td><button class="ak-show ' + r.status + '" data-pop="' + i + '">' + miniIcon(r.status) + '</button></td></tr>';
}).join('');
return '<table class="ak-table"><thead><tr><th>Поле</th><th>У нас</th><th>Оф.</th><th></th></tr></thead><tbody>' + trs + '</tbody></table>';
}
function chipsHtml(rows) {
const d = rows.filter(r => r.status === 'diff').length, p = rows.filter(r => r.status === 'partial').length, o = rows.filter(r => r.status === 'ok').length, nf = rows.filter(r => r.status === 'notfound').length, only = rows.filter(r => r.status === 'only_ours' || r.status === 'only_off').length;
return '<div class="ak-chips"><span class="ak-chip diff">расхожд. ' + d + '</span><span class="ak-chip partial">частично ' + p + '</span><span class="ak-chip ok">совпало ' + o + '</span><span class="ak-chip nf">нет на оф. ' + nf + '</span><span class="ak-chip">только с одной стороны ' + only + '</span></div>';
}
function renderReport() {
if (!lastReport) return;
panelPops = [];
if (lastReport.type === 'product') {
const R = lastReport, off = R.official;
setBody('<div class="ak-meta"><b>' + escapeHtml(R.title) + '</b></div><div class="ak-meta">Модель: <b>' + escapeHtml(R.model || '—') + '</b> · сверено полей: ' + R.rows.length + '</div>' +
'<div class="ak-src"><div class="ak-src-head"><span>Официальный сайт</span>' + (off && off.url ? '<a href="' + escapeHtml(off.url) + '" target="_blank">открыть оф.</a>' : '') + '</div>' +
(off && off.notFound ? '<div style="padding:12px 15px"><div class="ak-warn">Модель не найдена на ru.asko.com.</div></div>' : '<div style="padding:13px 15px">' + chipsHtml(R.rows) + '</div>' + rowsTableHtml(R.rows)) + '</div>' +
'<div class="ak-actions"><button class="ak-btn" id="ak-csv">Скачать CSV</button><button class="ak-btn ghost" id="ak-rerun">Перепроверить</button></div>');
} else {
let html = '';
lastReport.items.forEach(it => {
html += '<div class="ak-meta" style="margin-top:8px" data-ptn-model><b>' + escapeHtml(it.title) + '</b> (' + escapeHtml(it.model) + ')</div>' +
'<div class="ak-src"><div class="ak-src-head"><span>' + escapeHtml(it.model) + '</span>' + (it.official && it.official.url ? '<a href="' + escapeHtml(it.official.url) + '" target="_blank">открыть оф.</a>' : '') + '</div>' +
(it.official && it.official.notFound ? '<div style="padding:12px 15px"><div class="ak-warn">Не найдено на оф. сайте</div></div>' : '<div style="padding:13px 15px">' + chipsHtml(it.rows) + '</div>' + rowsTableHtml(it.rows)) + '</div>';
});
setBody(html + '<div class="ak-actions"><button class="ak-btn" id="ak-csv">Общий CSV</button><button class="ak-btn ghost" id="ak-rerun">Перепроверить</button></div>');
}
const rr = $('ak-rerun'); if (rr) rr.onclick = () => { lastReport = null; runNow(); };
const cv = $('ak-csv'); if (cv) cv.onclick = () => { lastReport.type === 'product' ? downloadProductCsv() : downloadCompareCsv(); };
body.querySelectorAll('.ak-show[data-pop]').forEach(b => b.onclick = e => { e.preventDefault(); e.stopPropagation(); showPop(b, panelPops[+b.dataset.pop]); });
}
function updateStatus() {
if (!lastReport) return;
let d = 0, p = 0, nf = 0, notFound = 0;
const acc = it => { d += it.rows.filter(r => r.status === 'diff').length; p += it.rows.filter(r => r.status === 'partial').length; nf += it.rows.filter(r => r.status === 'notfound').length; notFound += (it.official && it.official.notFound) ? 1 : 0; };
if (lastReport.type === 'product') acc(lastReport); else lastReport.items.forEach(acc);
const cls = notFound ? 'wait' : d ? 'diff' : p ? 'partial' : nf ? 'nf' : 'ok';
const txt = notFound ? notFound + ' не найдено' : (d || p || nf) ? [d ? d + ' расхожд.' : '', p ? p + ' частич.' : '', nf ? nf + ' нет на оф.' : ''].filter(Boolean).join(', ') : 'Сверка: совпало';
setSt(cls, txt);
}
function paintListCell(row, marks) {
const valEl = row.querySelector('.characteristics__property');
if (!valEl || !marks || !marks.length) return;
const ul = valEl.querySelector('ul');
if (ul) {
const lis = [...ul.querySelectorAll('li')];
if (lis.length === marks.length) { lis.forEach((li, i) => { li.classList.add('ak-page-li', marks[i].ok ? 'ak-page-ok' : 'ak-page-diff'); }); return; }
}
const div = document.createElement('div');
div.className = 'ak-marks';
div.style.marginTop = '4px';
div.innerHTML = marksHtml(marks);
valEl.parentNode && valEl.parentNode.insertBefore(div, valEl.nextSibling);
}
function highlightProductPage(rows) {
document.querySelectorAll('.characteristics__row, .spec-row, .product-specs li').forEach(row => {
row.classList.remove('ak-row-diff', 'ak-row-ok', 'ak-row-partial', 'ak-row-notfound');
row.querySelectorAll('.ak-inline,.ak-marks').forEach(n => n.remove());
row.querySelectorAll('li').forEach(li => li.classList.remove('ak-page-li', 'ak-page-ok', 'ak-page-diff', 'ak-page-nf', 'ak-li', 'ak-li-ok', 'ak-li-diff'));
});
document.querySelectorAll('.characteristics__row, .spec-row, .product-specs li').forEach(row => {
const n = row.querySelector('.characteristics__name, .spec-name, dt, .name'); if (!n) return;
const name = textOf(n);
const field = findFieldByName(name);
const rec = rows.find(r => (field && r.id === field.id) || normName(r.name) === normName(name));
if (!rec || rec.status === 'only_ours' || rec.status === 'only_off') return;
row.classList.add('ak-row-' + rec.status);
if (rec.items) paintListCell(row, rec.items.ours);
n.appendChild(makeInline(rec));
});
}
function highlightCompare(packs) {
document.querySelectorAll(CMP_ROW_SEL).forEach(row => {
const name = textOf(row.querySelector(CMP_NAME_SEL));
const field = findFieldByName(name);
[...row.querySelectorAll(CMP_CELL_SEL)].forEach((cell, i) => {
const pack = packs[i]; if (!pack) return;
cell.querySelectorAll('.ak-inline,.ak-marks').forEach(n => n.remove());
cell.classList.remove('ak-cell-ok', 'ak-cell-diff', 'ak-cell-partial', 'ak-cell-notfound');
cell.querySelectorAll('li').forEach(li => li.classList.remove('ak-page-li', 'ak-page-ok', 'ak-page-diff', 'ak-page-nf', 'ak-li', 'ak-li-ok', 'ak-li-diff'));
if (pack.session && pack.session.found === false) return;
const rec = pack.rows.find(r => (field && r.id === field.id) || normName(r.name) === normName(name));
if (!rec || rec.status === 'only_ours' || rec.status === 'only_off') return;
cell.classList.add('ak-cell-' + rec.status);
cell.appendChild(makeInline(rec));
});
});
}
async function runProduct() {
busyFlag = true; clearInterval(watchdog);
watchdog = setInterval(() => { if (busyFlag) showError('Превышено время ожидания (' + Math.round(WATCHDOG_MS / 1000) + ' с)'); }, WATCHDOG_MS);
const title = textOf(document.querySelector('h1')) || document.title;
const model = extractModel(title) || extractModel(location.pathname);
const ours = parseOursDocument(document);
setBody('<div class="ak-meta">Модель: <b>' + escapeHtml(model || 'Не определена') + '</b>. Ищу на ru.asko.com...</div>');
setSt('wait', 'Сверка: ищу…');
let official;
try {
official = await Promise.race([
loadOfficial(model, msg => { if (busyFlag) setBody('<div class="ak-meta">' + escapeHtml(msg) + '</div>'); }),
new Promise(res => setTimeout(() => res({ notFound: true, specs: {}, error: 'timeout', model, attempts: [{ u: 'timeout', r: 'Превышено время ожидания' }] }), OVERALL_TIMEOUT))
]);
} catch (e) { official = { notFound: true, specs: {}, error: String(e), model }; }
const rows = guard(() => compareSpecs(ours, official.specs || {}), 'compareSpecs');
if (rows == null) return;
guard(() => highlightProductPage(rows), 'highlight');
busyFlag = false; clearInterval(watchdog);
lastReport = { type: 'product', title, model, url: official.url || location.href, rows, official };
guard(renderReport, 'render');
updateStatus(); $('ak-panel').classList.add('open');
}
async function runCompare() {
busyFlag = true; clearInterval(watchdog);
watchdog = setInterval(() => { if (busyFlag) showError('Превышено время ожидания сравнения.'); }, WATCHDOG_MS);
setSt('wait', 'Сверка: сравнение…');
setBody('<div class="ak-meta">Ищу товары на странице сравнения…</div>');
const items = await waitCompareItems();
if (!items.length) { busyFlag = false; clearInterval(watchdog); setBody('<div class="ak-warn">Товары для сравнения не найдены</div>'); setSt('', 'Сверка ASKO'); return; }
const packs = [], compareItems = [];
for (let i = 0; i < items.length; i++) {
const item = items[i];
const model = item.model || extractModel(item.title);
setBody('<div class="ak-meta">Проверка ' + (i + 1) + '/' + items.length + ': <b>' + escapeHtml(model || item.title) + '</b>…</div>');
let official;
try { official = await loadOfficial(model); }
catch (e) { official = { notFound: true, specs: {}, error: String(e), model }; }
const rows = guard(() => compareSpecs(item.specs || {}, official.specs || {}), 'compareSpecs(сравнение)');
if (rows == null) return;
packs.push({ rows, session: { url: official.url || '', found: !official.notFound } });
compareItems.push({ title: item.title, model, href: item.href, rows, official });
}
guard(() => highlightCompare(packs), 'highlightCompare');
busyFlag = false; clearInterval(watchdog);
lastReport = { type: 'compare', items: compareItems };
guard(renderReport, 'render');
updateStatus(); $('ak-panel').classList.add('open');
}
async function runNow() { $('ak-panel').classList.add('open'); if (location.pathname.includes('/compare/')) await guard(runCompare, 'runCompare'); else await guard(runProduct, 'runProduct'); }
function init() {
if (!location.hostname.includes('asko-russia.ru')) return;
try { GM_registerMenuCommand('Сверить с ru.asko.com', runNow); } catch (e) {}
setSt('', 'Сверка ASKO v' + SCRIPT_VERSION);
}
init();
})();

// Автономная навигация Price Tools
;(function navigate({id,brand,accent,ink,light,legacy}){
 const tv=id==='tv', ms=id==='ms3', g=id==='gcv', prefix=tv?'':id+(legacy?'-spec-':'-');
 const root=()=>tv?document.getElementById('pt361-root')?.shadowRoot:document;
 const all=(d,s)=>Array.from(d.querySelectorAll(s));
 const make=(tag,cls,t='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=t;return n};
 function btn(t,click,cls='ptn-btn'){
   const n=make('button',cls,t);n.type='button';
   n.onclick=e=>{e.preventDefault();e.stopPropagation();click(n)};return n;
 }
 const key=s=>String(s||'').toLowerCase().replace(/ё/g,'е').replace(/[^a-zа-я0-9]/g,'');
 function label(n){
   if(!n)return '';
   const c=n.cloneNode(true);
   all(c,'button,script,style,svg,.original,.glossary-tooltip,.ks-note,.hasModal,[class$="-status"],[class$="-inline"],[class$="-chip"],.gcv-badge,.gcv-cell-source').forEach(x=>x.remove());
   return c.textContent.trim().replace(/\s+/g,' ').replace(/:$/,'');
 }
 const rowSel='.js-compare-row,.compare-table-block__row,.compare-table__row,.compare-row';
 const single='.characteristics__row,.spec-row,.char-row,.tech-spec-row,.product-specs li,.props__item';
 const names='.js-compare-cell-title,.compare-table-block__cell--title,.compare-table__name,.compare-cell--title,.compare-cell-title,.compare-table__cell-title,.characteristics__name,.spec-name,.props__name,th';
 const cells='.js-compare-cell,.compare-table-block__cell,.compare-table__value,.compare-cell--value,.compare-cell,.compare-table__cell,td';
 const selector=ms?'#ms3-summary-dialog':'#'+prefix+'panel';
 function mount(panel,body,scope){
   panel.dataset.ptn=id;
   const toggle=scope.querySelector('#'+prefix+'toggle');
   const css=make('style','ptn-style',`#ak-panel[data-ptn],.ptn-restore{--a:#906431;--t:#f5f7fa;--p:#202830}
#ak-panel[data-ptn]{box-sizing:border-box!important;overflow:hidden!important;border-radius:17px!important;border:1px solid #82909c55!important;box-shadow:0 18px 62px #0005!important;flex-direction:column!important;font-family:system-ui,Arial,sans-serif!important;max-height:min(86dvh,900px)!important;width:min(790px,calc(100vw - 24px))!important;right:12px!important;}
#ak-panel[data-ptn].open,#ak-panel[data-ptn]#gcv-panel:not(.gcv-collapsed){display:flex!important}
#ak-panel[data-ptn].gcv-collapsed{width:auto!important;max-width:96vw!important}
#ak-panel[data-ptn].gcv-collapsed .ptn-bar,#ak-panel[data-ptn].ptn-down,#ak-panel[data-ptn] .ptn-hidden,#ak-panel[data-ptn] .ptn-bar [hidden]{display:none!important}
#ak-panel[data-ptn]>:first-child{flex:none!important;display:flex;align-items:center;gap:8px;flex-wrap:wrap;background:#242629!important;border-bottom:3px solid #906431!important;padding:13px 15px!important;color:white!important}
#ak-panel[data-ptn]>:first-child :is(b,.logo,.gcv-title,strong,#ms3-summary-counts){color:white!important}
#ak-panel[data-ptn]>:first-child .logo,#ak-panel[data-ptn] :is(.gcv-run,#kb-run,#kd-run,.omk-run,#run){background:#906431!important;color:white!important;border:none!important;border-radius:9px!important}
#ak-panel[data-ptn] .ptn-scroll{min-height:0;overflow:auto!important;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#906431 transparent;overflow-wrap:anywhere}
#ak-panel[data-ptn] .ptn-bar{display:flex;flex-direction:column;flex:none;gap:8px;background:var(--p);padding:10px 12px;color:var(--t);border-bottom:1px solid #8797a538}
#ak-panel[data-ptn] .ptn-line,#ak-panel[data-ptn] .ptn-links{display:flex;gap:6px;align-items:center;min-width:0;overflow-x:auto;scrollbar-width:thin}
#ak-panel[data-ptn] .ptn-line{flex-wrap:wrap}
#ak-panel[data-ptn] .ptn-line strong{margin-right:auto;letter-spacing:.07em;font:700 11px system-ui;color:inherit}
#ak-panel[data-ptn] button.ptn-btn,#ak-panel[data-ptn] button.ptn-link,#ak-panel[data-ptn] button.ptn-fold,.ptn-restore,.ptn-pop-jump{box-sizing:border-box;cursor:pointer;appearance:none;font:600 12px/1.35 system-ui!important;text-transform:none!important;white-space:nowrap;letter-spacing:normal;display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;padding:7px 10px!important;border-radius:8px!important;color:var(--t)!important;background:transparent!important;border:1px solid #8896a664!important;height:auto!important;min-width:0}
#ak-panel[data-ptn] .ptn-links .ptn-btn{max-width:min(290px,70vw);overflow:hidden;text-overflow:ellipsis;display:block}
#ak-panel[data-ptn] .ptn-btn:hover,#ak-panel[data-ptn] .ptn-btn[aria-current=true],#ak-panel[data-ptn] button.ptn-link:hover,.ptn-restore,.ptn-pop-jump{background:#906431!important;color:white!important;border-color:transparent!important}
#ak-panel[data-ptn] button.ptn-link{display:flex;margin-top:6px;gap:4px;padding:4px 7px!important;font-size:11px!important;color:#d6e5f1!important}
#ak-panel[data-ptn] button.ptn-fold{display:flex;width:100%;margin:12px 0 6px;justify-content:space-between;text-align:left;white-space:normal;background:var(--p)!important;border-left:4px solid #906431!important;padding:12px!important;font-size:14px!important}
#ak-panel[data-ptn] .ptn-fold:after{content:'−';margin-left:8px;font-size:18px}
#ak-panel[data-ptn] .ptn-fold[aria-expanded=false]:after{content:'+'}
#ak-panel[data-ptn] .ptn-model-select{font:500 12px system-ui!important;max-width:100%;width:100%;height:32px!important;box-sizing:border-box;color:var(--t)!important;background:var(--p)!important;border:1px solid #8797a55c!important;padding:4px 8px;border-radius:7px}
.ptn-restore{position:fixed;right:14px;bottom:16px;z-index:2147483647;pointer-events:auto;box-shadow:0 6px 24px #0004;padding:12px 18px!important}
.ptn-pop-jump{margin:8px 0}
#ak-panel[data-ptn] table{overflow-wrap:anywhere}
#ak-panel[data-ptn] .gcv-list{max-height:none!important}
#ak-panel[data-ptn] .ptn-gcell{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:9px;border-bottom:1px solid #cad4df}
#ak-panel[data-ptn] .ptn-gcell small{display:block;color:#546476}
@media(max-width:600px),(max-height:520px){#ak-panel[data-ptn] .ptn-line strong{display:none}#ak-panel[data-ptn] .ptn-line{flex-wrap:nowrap}#ak-panel[data-ptn] .ptn-bar{gap:4px;padding:6px}#ak-panel[data-ptn] .ptn-fold{font-size:12px!important}#ak-panel[data-ptn] .ptn-scroll{padding:7px!important}#ak-panel[data-ptn]>:first-child{padding:7px!important;max-height:22dvh;overflow:auto}#ak-panel[data-ptn] .ptn-scroll table{min-width:480px}}

#ak-panel[data-ptn] .ptn-model-select{display:none}
#ak-panel[data-ptn] .ptn-links .ptn-btn{max-width:calc((100% - 18px)/4);min-width:min(100%,140px)}
#ak-panel[data-ptn] .ptn-links .ptn-btn:focus-visible,#ak-panel[data-ptn] .ptn-btn:focus-visible{outline:2px solid #906431;outline-offset:-2px}
@media(max-width:680px){#ak-panel[data-ptn] .ptn-model-select{display:block}#ak-panel[data-ptn] .ptn-model-select+.ptn-links{display:none}}

#ak-panel[data-ptn] .ptn-links{position:relative}
#ak-panel[data-ptn] .ptn-scroll{scroll-padding-top:8px}
#ak-panel[data-ptn] .ptn-model-select:focus-visible{outline:2px solid #906431}
#ak-panel[data-ptn] .ptn-line .ptn-btn:last-child{margin-left:auto}
#ak-panel[data-ptn] .ptn-fold:hover{border-color:#906431!important}
#ak-panel[data-ptn] .ptn-scroll[class*="ptn-scroll"] table{font-variant-numeric:tabular-nums}
`);
   (tv?scope:document.head).append(css);
   body.classList.add('ptn-scroll');
   const bar=make('div','ptn-bar');body.before(bar);
   let groups=[],active=0,entries=[],restore,rememberTop=0;
   const folded=new Map();
   function minimize(){
     if(restore)return;
     rememberTop=body.scrollTop;
     if(ms){if(panel.open)panel.close()}else panel.classList.add('ptn-down');
     toggle?.style.setProperty('display','none','important');
     restore=btn('↑ Вернуться к сверке · '+brand,back,'ptn-restore');
     (tv?scope:document.body).append(restore);
   }
   function back(){
     if(!restore)return;
     restore.remove();restore=null;
     panel.classList.remove('ptn-down');toggle?.style.removeProperty('display');
     if(ms&&!panel.open)panel.showModal();
     body.scrollTop=rememberTop;
   }
   if(ms)panel.addEventListener('toggle',()=>{if(panel.open&&restore)back()});
   function jump(node){
     if(!node?.isConnected){alert('Строка изменилась. Запустите сверку заново.');return}
     for(let n=node;n;n=n.parentElement)if(n.tagName==='DETAILS')n.open=true;
     const slide=node.closest('.swiper-slide,.subslide-compare'),swiper=slide?.closest('.swiper,.swiper-container')?.swiper;
     if(swiper?.slideTo&&swiper.slides){const i=[...swiper.slides].indexOf(slide);if(i>=0)swiper.slideTo(i,0)}
     if(!node.getClientRects().length){alert('Строка скрыта. Откройте характеристики или отключите «Только отличия» на сайте.');return}
     scope.querySelector('#modal.open')?.classList.remove('open');
     all(document,'.'+id+'-pop,.gcv-popover').forEach(n=>n.remove());
     if(ms?panel.open:g?!panel.classList.contains("gcv-collapsed"):panel.classList.contains("open"))minimize();
     requestAnimationFrame(()=>{
       node.scrollIntoView({block:'center',inline:'center',behavior:'instant'});
       node.animate?.([{outline:'3px solid '+accent,backgroundColor:accent+'33'},{outline:'3px solid '+accent,offset:.75},{outline:'3px solid transparent'}],2800);
     });
   }
   if(tv)panel.ptnDetail=node=>scope.querySelector('#modalBody').prepend(btn('↗ К характеристике',()=>jump(node),'ptn-pop-jump'));
   function collect(){
     if(tv&&panel.ptnFields?.some(x=>x.length))return panel.ptnFields;
     if(ms&&panel.ptnProducts?.length)return panel.ptnProducts.map(p=>[...p.cellMap].map(([name,node])=>({name,node})));
     const result=[];let rows=all(document,rowSel);
     if(!rows.length)rows=all(document,single);
     if(!rows.length&&location.pathname.includes('/compare/'))rows=all(document,'main table tr').filter(r=>!panel.contains(r)&&r.cells.length>1);
     for(const row of rows){
       const title=row.querySelector(names)||row.firstElementChild,name=label(title);
       if(!name)continue;
       const targets=row.matches(single)?[row]:all(row,cells).filter(c=>c!==title&&!c.contains(title)&&!title.contains(c)&&!c.closest('.swiper-slide-duplicate'));
       targets.forEach((node,i)=>(result[i]??=[]).push({name,node,alias:node.dataset.ptnAlias||row.dataset.ptnAlias}));
     }
     return result;
   }
   function attach(cell,node,name){
     if(!node||cell.querySelector('.ptn-link'))return;
     const b=btn('↗ На сайте',()=>jump(node),'ptn-link');
     b.title='Перейти к строке «'+name+'»';cell.append(b);
   }
   function decorate(container,i){
     const targets=new Map();
     for(const x of entries[i]||[])for(const s of [x.name,x.alias])if(s&&!targets.has(key(s)))targets.set(key(s),x.node);
     all(container,'tbody tr').forEach(tr=>{
       if(!tr.cells||tr.cells.length<2||tr.classList.contains('ms3-summary-row--only-official'))return;
       const c=tr.cells[0],name=tr.dataset.ptnField||label(c);
       attach(c,tr.ptnTarget||targets.get(key(name)),name);
     });
     all(container,'.sg-more > div > b').forEach(b=>{
       if(b.parentNode.querySelector('small'))attach(b.parentNode,targets.get(key(b.textContent)),b.textContent);
     });
   }
   scope.addEventListener('click',e=>{
     const row=e.target.closest('tr,.characteristics__row,.js-compare-row,.sg-more > div,.js-comparison-table-block-cell,.js-comparison-cell');
     if(!row)return;
     const link=row.querySelector('.ptn-link'),target=panel.contains(row)?null:e.target.closest(cells)||row;
     if(!link&&!target)return;
     setTimeout(()=>{
       const pop=scope.querySelector(tv?'#modal.open #modalBody':g?'.gcv-popover':'.'+id+'-pop');
       if(pop&&!pop.querySelector('.ptn-pop-jump'))pop.prepend(btn('↗ К характеристике',()=>link?link.click():jump(target),'ptn-pop-jump'));
     },0);
   },true);
   function focusModel(i){
     active=i;
     groups.forEach((group,j)=>group.tab?.setAttribute('aria-current',String(i===j)));
     const activeTab=groups[i]?.tab;
     if(activeTab){
       const strip=activeTab.parentNode;
       if(activeTab.offsetLeft+activeTab.offsetWidth>strip.scrollLeft+strip.clientWidth||activeTab.offsetLeft<strip.scrollLeft)
         strip.scrollLeft=activeTab.offsetLeft-(strip.clientWidth-activeTab.offsetWidth)/2;
     }
   }
   function fold(group,closed){
     folded.set(group.key,closed);
     group.head.setAttribute('aria-expanded',String(!closed));
     group.nodes.forEach(n=>n.classList.toggle('ptn-hidden',closed));
   }
   function update(){
     observer.disconnect();
     try{
       const top=body.scrollTop, left=bar.querySelector('.ptn-links')?.scrollLeft||0;
       all(body,".ptn-fold").forEach(n=>n.remove());
       entries=collect();
       groups=[];
       const children=[...(g?body.querySelector(".gcv-output"):body).children];
       for(const n of children){
         if(n.hasAttribute('data-ptn-model')){
           const name=n.dataset.ptnModel||label(n)||'Товар '+(groups.length+1);
           const i=groups.length;
           const group={key:i+name,name,nodes:[]};
           const head=btn((i+1)+'. '+name,()=>{fold(group,head.getAttribute('aria-expanded')==='true');focusModel(i)},'ptn-fold');
           group.head=head;n.before(head);groups.push(group);
           if(!n.dataset.ptnModel){n.classList.add('ptn-hidden');continue}
         }
         if(groups.length&&!n.matches('[class$="-actions"],[data-ptn-end]'))groups.at(-1).nodes.push(n);
       }
       if(ms)active=panel.ptnIndex||0;
       else if(active>=groups.length)active=0;
       const line=make('div','ptn-line'),links=make('div','ptn-links');
       bar.replaceChildren(line,links);
       line.append(make('strong','',brand.toUpperCase()+'  /  СВЕРКА'));
       if(groups.length)line.append(btn('Свернуть все',()=>groups.forEach(x=>fold(x,true))),btn('Раскрыть все',()=>groups.forEach(x=>fold(x,false))));
       if(ms)line.append(btn(body.classList.contains('ptn-hidden')?'Раскрыть':'Скрыть характеристики',b=>{body.classList.toggle('ptn-hidden');b.textContent=body.classList.contains('ptn-hidden')?'Раскрыть':'Скрыть характеристики'}));
       line.append(btn('− Свернуть окно',minimize));
       if(ms&&panel.ptnProducts?.length){
         groups=panel.ptnProducts.map((p,i)=>{
           const tab=btn((i+1)+'. '+p.model,()=>{if(p.state==='verified'){body.classList.remove('ptn-hidden');p.statusNodes.action.click();body.scrollTop=0}else alert('Проверка этой модели ещё не завершена.')});
           links.append(tab);return {tab};
         });
       }else groups.forEach((group,i)=>{
         const short=group.name.length>31?'…'+group.name.slice(-28):group.name;
         const tab=btn((i+1)+'. '+short,()=>{
           fold(group,false);focusModel(i);
           body.scrollTop+=group.head.getBoundingClientRect().top-body.getBoundingClientRect().top-6;
         });
         tab.title=group.name;links.append(tab);group.tab=tab;
         fold(group,!!folded.get(group.key));
         group.nodes.forEach(n=>{decorate(n,i);all(n,".ptn-gcell").forEach(c=>attach(c,c.ptnTarget,label(c))) });
       });
       if(!groups.length||ms)decorate(body,active);
       links.hidden=!groups.length;
       if(groups.length>1){
         const picker=make('select','ptn-model-select');
         picker.setAttribute('aria-label','Перейти к товару');
         picker.add(new Option('Все товары ('+groups.length+')',''));
         groups.forEach((group,i)=>picker.add(new Option(group.tab.textContent,String(i))));
         picker.onchange=()=>{if(picker.value!=='')groups[+picker.value].tab.click();picker.value=''};
         links.before(picker);
       }
       focusModel(active);
       body.scrollTop=top;links.scrollLeft=left;
     }finally{observer.observe(ms?body.querySelector('tbody'):g?body.querySelector('.gcv-output'):body,{childList:true})}
   }
   const observer=new MutationObserver(update);
   update();
 }
 function check(){
   const scope=root(),panel=scope?.querySelector(selector);
   const body=panel?.querySelector(ms?'.ms3-summary-table-wrap':g?'.gcv-body':tv?'#content':'#'+prefix+'body');
   if(!body)return false;
   if(!panel.dataset.ptn)mount(panel,body,scope);
   return true;
 }
 if(!check()){
   const watch=new MutationObserver(()=>{if(check())watch.disconnect()});
   watch.observe(document.body||document.documentElement,{childList:true,subtree:!document.body});
 }
})({"brand": "ASKO", "id": "ak", "accent": "#906431", "ink": "#242629", "light": false, "legacy": false, "version": "2.10.1", "file": "asko-russia-spec-checker.user.js"});
