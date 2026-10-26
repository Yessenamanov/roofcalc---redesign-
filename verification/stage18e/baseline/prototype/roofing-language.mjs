// Presentation vocabulary only. Never mutate the calculation or its diagnostics.
export const PRELIMINARY_WARNING='Предварительный расчёт. Перед заказом проверьте размеры и параметры материала.';
export function faceLabel(id){const match=String(id??'').match(/^F(\d+)$/);return match?'Скат '+match[1]:'Скат';}
export const fieldNames={fromMm:'Нижняя граница запрещённой длины',toMm:'Верхняя граница запрещённой длины',L:'Длина крыши в плане L',W:'Ширина крыши в плане W',h:'Высота конька над карнизом h',r:'Расстояние от карниза до конька в плане r',a:'Отступ начала конька a',c:'Отступ конца конька c',grossWidthMm:'Полная ширина листа',workingWidthMm:'Рабочая ширина листа',minMm:'Минимальная длина листа',maxMm:'Максимальная длина листа',stepMm:'Шаг допустимых длин от нуля',eaveMm:'Выпуск за карниз по поверхности',ridgeMm:'Отступ от конька по поверхности',endLapMm:'Торцевой нахлёст',maxParts:'Максимум частей в ряду',modulePitchMm:'Шаг модуля',modulePhaseMm:'Первая модульная линия от карниза',orderLengthStepMm:'Шаг допустимых длин',orderLengthOriginMm:'Начальная точка сетки длин',lowerEndPhaseMm:'Положение нижнего торца в модуле',upperEndPhaseMm:'Положение верхнего торца в модуле',allowLowerTrim:'Разрешение нижней подрезки',allowUpperTrim:'Разрешение верхней подрезки',forbiddenIntervals:'Запрещённые длины',bottomMm:'Нижнее основание трапеции',topMm:'Верхнее основание трапеции',heightMm:'Длина трапеции по поверхности',offsetMm:'Смещение верхнего основания',widthMm:'Длина карниза',slope1Mm:'Длина ската 1 по поверхности',slope2Mm:'Длина ската 2 по поверхности'};
export const dimensionHelp={
  L:'По горизонтали вдоль длинной стороны карнизного прямоугольника, между его углами.',
  W:'По горизонтали поперёк карнизного прямоугольника, между противоположными карнизами.',
  h:'По вертикали от плоскости карнизов до конька или вершины шатра.',
  r:'По горизонтали от карниза ската 1 до проекции конька, поперёк ширины W.',
  a:'По горизонтали от начального торца крыши до начала конька, вдоль длины L.',
  c:'По горизонтали от конца конька до противоположного торца крыши, вдоль длины L.'
};
const terms={TEST_ONLY_EQUAL_MATHEMATICAL_SURFACE:'Контрольная модель покрытия по поверхности',TEST_ONLY_PHYSICAL_A_V1:'Контрольная модель профиля A',RESEARCH_ONLY:'Только контрольная модель',UNVERIFIED_PROFILE:'производственные правила не подтверждены',EXPLICIT_LENGTH_RULES_FAILED:'ограничения длины нарушены',DRAFT:'предварительный расчёт',TEST_ONLY:'только контрольная модель',PRODUCT_CARD:'данные карточки товара',SIMULATED_CANDIDATE_VALID:'геометрическая проверка пройдена в модели',UNKNOWN:'неизвестно',CONFIRMED_EXACT:'подтверждено для точного профиля',PUBLISHED_GENERIC:'общие опубликованные сведения',CONFLICT:'противоречивые сведения',HIP:'наклонное ребро',RIDGE:'конёк',RIGHT:'правая подрезка',LEFT:'левая подрезка',TOP:'верхняя подрезка',DIAGONAL:'диагональная подрезка'};
export function roofingText(value){
  let text=String(value??'');
  // Historical snapshots retain their original provenance; present the durable source without a stale version.
  text=text.replace('PROJECT_CONTEXT.md v3.2 §6:','Сведения о профиле, раздел 6:');
  text=text.replace(/^(?:UNSUPPORTED|INVALID|NUMERIC_BALANCE_UNPROVEN):\s*/, '');
  text=text.replace(/^Размер ([LWhrac]):/, '$1:').replace('Выбранная длина после min и шага превышает max.','Выбранная длина после применения минимальной длины и шага превышает максимум.');
  for(const [key,label]of Object.entries(fieldNames).sort((a,b)=>b[0].length-a[0].length))text=text.replace(new RegExp('\\b'+key+'\\b','g'),label);
  for(const [key,label]of Object.entries(terms))text=text.replace(new RegExp('\\b'+key+'\\b','g'),label);
  return text.replace(/\bSKU\b/g,'артикул').replace(/\bexact\b/gi,'конкретного').replace(/\bmin\/max\b/g,'минимальная и максимальная длина').replace(/\bmin\b/g,'минимум').replace(/\bmax\b/g,'максимум').replace(/\bstep\b/g,'шаг').replace(/\borigin\b/g,'начальная точка').replace(/\bk × /g,'целое число × ').replace(/\b3D-углы\b/g,'углы в пространстве').replace(/Лучший среди проверенных кандидатов/g,'Лучший среди проверенных вариантов')
    .replace(/\bRequiredCover\b/g,'требуемый контур покрытия').replace(/\bSheetBlank\b/g,'заготовка листа')
    .replace(/\bside lap\b/gi,'боковой нахлёст').replace(/\bend lap\b/gi,'торцевой нахлёст').replace(/\bgross area\b/gi,'площадь заготовок (брутто)')
    .replace(/\bF(\d+)\b(?![-.])/g,'скат $1').replace(/[Сс]кат\s+скат\s+(\d+)/g,'Скат $1');
}
export function diagnosticText(d){return roofingText(d?.message??'Условие расчёта не подтверждено. Проверьте размеры и параметры материала.');}
export function inputErrorText(error,{known=true}={}){
  if(!known)return 'Расчёт не завершён из-за внутренней ошибки. Повторите расчёт. Если ошибка повторяется, сохраните введённые размеры для проверки.';
  if(error.code==='INCOMPATIBLE_HIP_EAVES')return 'Не совпадают карнизные свесы соседних скатов. После изменения размеров крыши индивидуальные свесы не сходятся вдоль общего наклонного ребра. Проверьте свесы или используйте действие «Согласовать свесы». Перед заменой вы увидите все значения.';
  if(/Для симметричного шаблона нужны чётные размеры плана/.test(error.message??''))return 'Этот размер пока не поддерживается вычислительной моделью симметричной крыши: для вальмовой формы нужна чётная ширина, для шатровой также чётная длина в миллиметрах. Это ограничение расчётной модели, а не признак физически неправильной крыши. Введённые размеры сохранены без округления.';
  if(error.code==='RIDGE_NOT_PRESENT')return 'У этого ската нет горизонтального конька. Установите отступ от конька равным 0.';
  if(error.code==='RIDGE_REMOVES_MEASURED_FACE')return 'Отступ от конька перекрывает весь скат. Уменьшите отступ: он должен быть меньше длины ската по поверхности.';
  if(error.code==='EMPTY_REQUIRED_COVER')return 'С заданными выпуском и отступом не осталось площади покрытия. Проверьте параметры контура этого ската.';
  if(/(?:JSON|DTO|boolean|нормализован|Нужен полный ввод|Нужны только roof|Геометрия ядра|Геометрия не подтверждена)/i.test(error.message??''))return 'Не удалось построить крышу по этим параметрам. Проверьте размеры, положение конька и выбранную форму. При повторении ошибки сбросьте параметры.';
  let message=roofingText(error.message);
  if(/[A-Z][A-Z_]+_[A-Z_]+/.test(message))return 'Раскладка не получена при заданных ограничениях. Проверьте длины, нахлёст по длине и разрешённые подрезки материала.';
  if(error.field==='rows')message+=' Проверьте максимальную длину листа, нахлёст по длине, число частей и ограничения подрезки. Для металлочерепицы проверьте также шаг модуля и условия стыка.';
  else if(!/проверьте|введите|увеличьте|уменьшите|выберите|верните|используйте/i.test(message))message+=' Проверьте '+(fieldNames[error.field]??'размеры и параметры материала').toLowerCase()+'.';
  return message;
}
