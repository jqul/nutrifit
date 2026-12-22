import type { MetricDefinition, MetricValue } from './bodyMetrics'
import type { PlanPhase } from './planPhases'
import { UserProfile, ClientData, DietPlan, WeightEntry, CycleEntry, DailyCheckin, ProgressPhotoSession, FollowedPlan, MealLog, Appointment, ClinicalNote } from '../types'
import { PlanVersionRow, PlanSnapshot } from './planVersions'
import { DietTemplateRow, RecipeRow, InvoiceRow, CustomSurveyRow, SurveyResponseRow, BloodMarkerRow, GuideRow, EatingOutGuideRow, DietPlanChangeRow } from './supabase-types'
import { periodKeyFor } from './surveyPeriod'
import { normalizeWeekPrefs } from './weekPrefs'

export const DEMO_NUTRICIONISTA_ID = 'demo-nutri-001'

export const DEMO_NUTRICIONISTA_PROFILE: UserProfile = {
  uid: DEMO_NUTRICIONISTA_ID,
  email: 'demo@nutrifit.app',
  displayName: 'Alex Nutricionista',
  role: 'trainer',
  approved: true,
  createdAt: Date.now(),
  customAnamnesisQuestions: [
    { id: 'demo-q1', label: '¿Sigues alguna dieta religiosa o cultural (halal, kosher, vegana estricta...)?', type: 'yesno', required: false },
    { id: 'demo-q2', label: '¿Cómo valorarías tu nivel de estrés habitual?', type: 'scale', required: false },
    { id: 'demo-q3', label: '¿Cuál es tu comida favorita del día?', type: 'choice', options: ['Desayuno', 'Comida', 'Cena'], required: false },
  ],
  logoUrl: null,
  accentColor: null,
  customDomain: null,
  contactPhone: '+34 600 987 654',
  appName: 'Alex Nutrición',
  consentDocumentUrl: null,
  accountMode: 'professional',
}

function toLocalISODate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function daysAgo(n: number): string {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return toLocalISODate(d)
}

// Placeholder de foto de progreso (SVG a color, sin depender de un bucket real).
// btoa() a pelo trata la cadena como Latin-1 byte a byte, así que una tilde
// o "ñ" (multibyte en UTF-8) produce un base64 corrupto y la imagen no
// carga — encodeURIComponent+unescape antes de btoa evita justo eso (mismo
// arreglo que ya tenía mealPlaceholder más abajo).
function placeholderPhoto(label: string, color: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="${color}"/><text x="50%" y="50%" font-family="sans-serif" font-size="16" fill="#fff" text-anchor="middle" dominant-baseline="middle">${label}</text></svg>`
  return `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`
}

// ── Clientes ────────────────────────────────────────────────

export const DEMO_CLIENTS: ClientData[] = [
  {
    id: 'demo-client-001',
    nutricionistaId: DEMO_NUTRICIONISTA_ID,
    token: 'demo-token-maria',
    authUserId: null,
    name: 'María', surname: 'Torres',
    phone: '600111222', email: 'maria@demo.nutrifit.app',
    birthDate: '1990-04-12', gender: 'Mujer', heightCm: 165,
    goal: 'perder_peso',
    allergies: 'Intolerancia a la lactosa', foodDislikes: 'merluza, salmón',
    notes: 'Prefiere comidas sencillas de preparar entre semana, cocina los domingos para toda la semana.',
    reportNotes: 'Evolución muy buena, ritmo de pérdida sostenible. Mantener la pauta actual y revisar en 4 semanas. Reforzar la hidratación los días de más calor.',
    consentAcceptedAt: null, consentSignedName: null,
    monthlyPrice: 45, goalWeightKg: 62, customMessages: {}, tags: ['Pérdida de grasa - Nivel 1'],
    createdAt: Date.now() - 60 * 86400000,
    lastReviewedAt: null,
  },
  {
    id: 'demo-client-002',
    nutricionistaId: DEMO_NUTRICIONISTA_ID,
    token: 'demo-token-carlos',
    authUserId: null,
    name: 'Carlos', surname: 'Ruiz',
    phone: '600333444', email: 'carlos@demo.nutrifit.app',
    birthDate: '1995-09-03', gender: 'Hombre', heightCm: 180,
    goal: 'ganar_masa',
    allergies: '',
    notes: 'Entrena 5 días/semana, necesita opciones altas en proteína para llevar al gimnasio.',
    reportNotes: '',
    consentAcceptedAt: null, consentSignedName: null,
    monthlyPrice: 60, goalWeightKg: 78, customMessages: {}, tags: ['Ganancia muscular', 'Deportista'],
    createdAt: Date.now() - 90 * 86400000,
    lastReviewedAt: null,
    weekPrefs: normalizeWeekPrefs({ cookMode: 'lote', cookDays: [6], appliances: ['horno', 'freidora', 'microondas'], days: ['taper', 'taper', 'rapido', 'taper', 'rapido', 'fuera', 'tiempo'], notes: 'El jueves ceno fuera con amigos.', updatedAt: new Date(Date.now() - 2 * 86400000).toISOString() }),
  },
  {
    id: 'demo-client-003',
    nutricionistaId: DEMO_NUTRICIONISTA_ID,
    token: 'demo-token-laura',
    authUserId: null,
    name: 'Laura', surname: 'Gómez',
    phone: '600555666', email: 'laura@demo.nutrifit.app',
    birthDate: '1988-01-20', gender: 'Mujer', heightCm: 170,
    goal: 'salud',
    allergies: 'Alergia a los frutos secos', foodDislikes: 'coliflor, anchoas',
    hideNumbers: true,
    notes: 'Lleva 10 días sin registrar check-in — pendiente de contactar. Su app muestra el plan sin cifras (calorías ni macros) a propósito.',
    reportNotes: '',
    consentAcceptedAt: null, consentSignedName: null,
    monthlyPrice: 40, goalWeightKg: null, customMessages: {}, tags: ['Pérdida de grasa - Nivel 1', 'Riesgo de abandono'],
    createdAt: Date.now() - 45 * 86400000,
    lastReviewedAt: null,
  },
  // Dos bajas (no cuentan como clientes activos): enseñan la sección "De baja" y las métricas de abandono.
  {
    id: 'demo-client-004',
    nutricionistaId: DEMO_NUTRICIONISTA_ID,
    token: 'demo-token-pablo',
    authUserId: null,
    name: 'Pablo', surname: 'Ibáñez',
    phone: '600777888', email: 'pablo@demo.nutrifit.app',
    birthDate: '1990-06-11', gender: 'Hombre', heightCm: 176,
    goal: 'perder_peso', allergies: '', notes: '', reportNotes: '',
    consentAcceptedAt: null, consentSignedName: null,
    monthlyPrice: 50, goalWeightKg: 80, customMessages: {}, tags: [],
    createdAt: Date.now() - 130 * 86400000,
    lastReviewedAt: null,
    bajaAt: Date.now() - 18 * 86400000, bajaReason: 'precio', bajaNote: 'Le pareció cara la cuota mensual.',
  },
  {
    id: 'demo-client-005',
    nutricionistaId: DEMO_NUTRICIONISTA_ID,
    token: 'demo-token-irene',
    authUserId: null,
    name: 'Irene', surname: 'Soto',
    phone: '600999000', email: 'irene@demo.nutrifit.app',
    birthDate: '1984-02-27', gender: 'Mujer', heightCm: 164,
    goal: 'perder_peso', allergies: '', notes: '', reportNotes: '',
    consentAcceptedAt: null, consentSignedName: null,
    monthlyPrice: 45, goalWeightKg: 60, customMessages: {}, tags: [],
    createdAt: Date.now() - 200 * 86400000,
    lastReviewedAt: null,
    bajaAt: Date.now() - 52 * 86400000, bajaReason: 'objetivo_logrado', bajaNote: '',
  },
]

// ── Planes de dieta ─────────────────────────────────────────

// Historial de cambios de objetivos del plan (demo). María: dos ajustes recientes.
const daysAgoISO = (n: number) => new Date(Date.now() - n * 86400000).toISOString()
export const DEMO_PLAN_CHANGES: Record<string, DietPlanChangeRow[]> = {
  'demo-client-001': [
    { id: 'demo-chg-2', plan_id: 'demo-plan-maria', client_id: 'demo-client-001', changed_at: daysAgoISO(12), changed_by: DEMO_NUTRICIONISTA_ID,
      changes: [{ field: 'kcal_target', from: 1700, to: 1600 }, { field: 'protein_g', from: 120, to: 130 }], reason: 'Peso estancado 2 semanas' },
    { id: 'demo-chg-1', plan_id: 'demo-plan-maria', client_id: 'demo-client-001', changed_at: daysAgoISO(26), changed_by: DEMO_NUTRICIONISTA_ID,
      changes: [{ field: 'kcal_target', from: 1800, to: 1700 }], reason: 'Bajada de peso más lenta de lo esperado' },
  ],
}

export const DEMO_DIET_PLANS: Record<string, DietPlan> = {
  'demo-client-001': {
    id: 'demo-plan-maria', clientId: 'demo-client-001', nutricionistaId: DEMO_NUTRICIONISTA_ID,
    name: 'Plan de dieta', kcalTarget: 1600, proteinG: 130, carbsG: 150, fatG: 45, fiberG: 28,
    advice: 'Prioriza la proteína en cada comida y bebe al menos 2L de agua al día. Vamos muy bien con la pérdida de peso, ¡sigue así!',
    isActive: true,
    meals: [
      { id: 'm1', name: 'Desayuno', time: '08:00', kcalTarget: 350, items: [
        { id: 'i1', foodName: 'Yogur natural sin lactosa', quantity: '150', unit: 'g', kcal: 90, proteinG: 8, carbsG: 10, fatG: 2 },
        { id: 'i2', foodName: 'Avena', quantity: '40', unit: 'g', kcal: 150, proteinG: 5, carbsG: 27, fatG: 3 },
        { id: 'i3', foodName: 'Arándanos', quantity: '50', unit: 'g', kcal: 30, proteinG: 0, carbsG: 7, fatG: 0 },
      ]},
      { id: 'm2', name: 'Comida', time: '14:00', kcalTarget: 550, items: [
        // Ligados a la receta propia "Pollo con arroz y verduras" (recipeId)
        // para que el recetario dinámico del plan tenga algo que mostrar.
        { id: 'i4', foodName: 'Pechuga de pollo', quantity: '150', unit: 'g', kcal: 230, proteinG: 45, carbsG: 0, fatG: 5, recipeId: 'demo-recipe-002' },
        { id: 'i5', foodName: 'Arroz integral', quantity: '60', unit: 'g', kcal: 210, proteinG: 5, carbsG: 44, fatG: 2, recipeId: 'demo-recipe-002' },
        { id: 'i6', foodName: 'Verdura al vapor', quantity: '200', unit: 'g', kcal: 60, proteinG: 3, carbsG: 12, fatG: 0, recipeId: 'demo-recipe-002' },
      ]},
      { id: 'm3', name: 'Merienda', time: '17:30', kcalTarget: 150, items: [
        { id: 'i7', foodName: 'Manzana', quantity: '1', unit: 'ud', kcal: 80, proteinG: 0, carbsG: 21, fatG: 0 },
        { id: 'i8', foodName: 'Almendras', quantity: '15', unit: 'g', kcal: 90, proteinG: 3, carbsG: 2, fatG: 8 },
      ]},
      { id: 'm4', name: 'Cena', time: '21:00', kcalTarget: 550, items: [
        { id: 'i9', foodName: 'Salmón', quantity: '150', unit: 'g', kcal: 280, proteinG: 35, carbsG: 0, fatG: 15 },
        { id: 'i10', foodName: 'Boniato asado', quantity: '150', unit: 'g', kcal: 130, proteinG: 2, carbsG: 30, fatG: 0 },
        { id: 'i11', foodName: 'Ensalada verde', quantity: '100', unit: 'g', kcal: 20, proteinG: 1, carbsG: 3, fatG: 0 },
      ]},
    ],
    supplements: [
      { id: 's1', name: 'Multivitamínico', dose: '1 cápsula', timing: 'Con el desayuno', visibleToClient: true },
    ],
    createdAt: Date.now() - 40 * 86400000, updatedAt: Date.now() - 16 * 86400000,
  },
  'demo-client-002': {
    id: 'demo-plan-carlos', clientId: 'demo-client-002', nutricionistaId: DEMO_NUTRICIONISTA_ID,
    name: 'Plan de dieta', kcalTarget: 2800, proteinG: 180, carbsG: 320, fatG: 80, fiberG: 35,
    advice: 'Superávit calórico progresivo. Los días de entreno (lunes, miércoles y viernes) no te saltes la merienda post-entreno. La comida tiene dos variantes: marca en tu panel si hoy es día de entreno o de descanso para ver la que te toca.',
    isActive: true,
    // Ejemplo de cuadrante semanal: desayuno/comida/cena se repiten todos
    // los días (dayOfWeek null), y la merienda post-entreno solo aparece
    // los días que entrena (lunes=0, miércoles=2, viernes=4) — el caso de
    // uso que el propio nutricionista describió. La comida además usa carb
    // cycling (dayType), independiente del día de la semana porque el
    // entreno real de Carlos no siempre cae justo lunes/miércoles/viernes:
    // más carbohidratos en día ON, más grasas saludables en día OFF.
    meals: [
      { id: 'm1', name: 'Desayuno', time: '07:30', kcalTarget: 600, dayOfWeek: null, items: [
        { id: 'i1', foodName: 'Huevos revueltos', quantity: '3', unit: 'ud', kcal: 220, proteinG: 18, carbsG: 2, fatG: 15 },
        { id: 'i2', foodName: 'Pan integral', quantity: '80', unit: 'g', kcal: 200, proteinG: 8, carbsG: 38, fatG: 2 },
        { id: 'i3', foodName: 'Aguacate', quantity: '50', unit: 'g', kcal: 80, proteinG: 1, carbsG: 4, fatG: 7 },
      ]},
      { id: 'm2-on', name: 'Comida', time: '13:30', kcalTarget: 800, dayOfWeek: null, dayType: 'on', items: [
        { id: 'i4', foodName: 'Ternera magra', quantity: '200', unit: 'g', kcal: 380, proteinG: 50, carbsG: 0, fatG: 18 },
        { id: 'i5', foodName: 'Pasta integral', quantity: '100', unit: 'g', kcal: 350, proteinG: 13, carbsG: 68, fatG: 2 },
      ]},
      { id: 'm2-off', name: 'Comida', time: '13:30', kcalTarget: 750, dayOfWeek: null, dayType: 'off', items: [
        { id: 'i4-off', foodName: 'Ternera magra', quantity: '200', unit: 'g', kcal: 380, proteinG: 50, carbsG: 0, fatG: 18 },
        { id: 'i5-off', foodName: 'Verduras salteadas', quantity: '200', unit: 'g', kcal: 90, proteinG: 3, carbsG: 10, fatG: 4 },
        { id: 'i6-off', foodName: 'Aguacate', quantity: '100', unit: 'g', kcal: 160, proteinG: 2, carbsG: 8.5, fatG: 14.7 },
      ]},
      { id: 'm3-lun', name: 'Post-entreno', time: '18:00', kcalTarget: 400, dayOfWeek: 0, items: [
        { id: 'i6-lun', foodName: 'Batido de proteína', quantity: '1', unit: 'scoop', kcal: 120, proteinG: 24, carbsG: 3, fatG: 1 },
        { id: 'i7-lun', foodName: 'Plátano', quantity: '1', unit: 'ud', kcal: 100, proteinG: 1, carbsG: 27, fatG: 0 },
      ]},
      { id: 'm3-mie', name: 'Post-entreno', time: '18:00', kcalTarget: 400, dayOfWeek: 2, items: [
        { id: 'i6-mie', foodName: 'Batido de proteína', quantity: '1', unit: 'scoop', kcal: 120, proteinG: 24, carbsG: 3, fatG: 1 },
        { id: 'i7-mie', foodName: 'Plátano', quantity: '1', unit: 'ud', kcal: 100, proteinG: 1, carbsG: 27, fatG: 0 },
      ]},
      { id: 'm3-vie', name: 'Post-entreno', time: '18:00', kcalTarget: 400, dayOfWeek: 4, items: [
        { id: 'i6-vie', foodName: 'Batido de proteína', quantity: '1', unit: 'scoop', kcal: 120, proteinG: 24, carbsG: 3, fatG: 1 },
        { id: 'i7-vie', foodName: 'Plátano', quantity: '1', unit: 'ud', kcal: 100, proteinG: 1, carbsG: 27, fatG: 0 },
      ]},
      { id: 'm4', name: 'Cena', time: '21:30', kcalTarget: 700, dayOfWeek: null, items: [
        { id: 'i8', foodName: 'Merluza', quantity: '200', unit: 'g', kcal: 200, proteinG: 40, carbsG: 0, fatG: 4 },
        { id: 'i9', foodName: 'Patata cocida', quantity: '250', unit: 'g', kcal: 220, proteinG: 5, carbsG: 50, fatG: 0 },
      ]},
    ],
    supplements: [
      { id: 's1', name: 'Proteína whey', dose: '1 scoop', timing: 'Post-entreno', visibleToClient: true },
      { id: 's2', name: 'Creatina', dose: '5g', timing: 'Cualquier momento del día', visibleToClient: true },
    ],
    createdAt: Date.now() - 75 * 86400000, updatedAt: Date.now() - 21 * 86400000,
  },
  'demo-client-003': {
    id: 'demo-plan-laura', clientId: 'demo-client-003', nutricionistaId: DEMO_NUTRICIONISTA_ID,
    name: 'Plan de dieta', kcalTarget: 1900, proteinG: 100, carbsG: 200, fatG: 60, fiberG: 25,
    advice: 'Llevamos unos días sin noticias — escríbeme si algo del plan no te está encajando, lo ajustamos juntas.',
    isActive: true,
    meals: [
      { id: 'm1', name: 'Desayuno', time: '08:30', kcalTarget: 400, items: [
        { id: 'i1', foodName: 'Tostadas integrales', quantity: '2', unit: 'ud', kcal: 180, proteinG: 6, carbsG: 32, fatG: 2 },
        { id: 'i2', foodName: 'Tomate y aceite de oliva', quantity: '1', unit: 'ración', kcal: 100, proteinG: 1, carbsG: 5, fatG: 9 },
      ]},
      // Pauta flexible por opciones: a Laura le cuesta seguir una pauta
      // cerrada, así que la comida y la cena tienen dos alternativas
      // intercambiables cada una — ella elige cuál sigue según el día.
      { id: 'm2a', name: 'Lentejas estofadas', time: '14:30', kcalTarget: 700, optionGroup: 'demo-og-laura-comida', optionLabel: 'Opción A', items: [
        { id: 'i3', foodName: 'Lentejas estofadas', quantity: '300', unit: 'g', kcal: 350, proteinG: 20, carbsG: 55, fatG: 5 },
        { id: 'i4', foodName: 'Pan', quantity: '40', unit: 'g', kcal: 100, proteinG: 3, carbsG: 20, fatG: 1 },
      ]},
      { id: 'm2b', name: 'Pasta con atún y tomate', time: '14:30', kcalTarget: 700, optionGroup: 'demo-og-laura-comida', optionLabel: 'Opción B', items: [
        { id: 'i3b', foodName: 'Pasta integral', quantity: '80', unit: 'g', kcal: 280, proteinG: 10, carbsG: 55, fatG: 2 },
        { id: 'i4b', foodName: 'Atún al natural', quantity: '100', unit: 'g', kcal: 116, proteinG: 26, carbsG: 0, fatG: 1 },
        { id: 'i5b', foodName: 'Tomate frito', quantity: '100', unit: 'g', kcal: 70, proteinG: 1, carbsG: 8, fatG: 4 },
      ]},
      { id: 'm3a', name: 'Tortilla francesa con espárragos', time: '21:00', kcalTarget: 600, optionGroup: 'demo-og-laura-cena', optionLabel: 'Opción A', items: [
        { id: 'i5', foodName: 'Tortilla francesa', quantity: '2', unit: 'huevos', kcal: 180, proteinG: 14, carbsG: 1, fatG: 13 },
        { id: 'i6', foodName: 'Espárragos trigueros', quantity: '150', unit: 'g', kcal: 40, proteinG: 4, carbsG: 5, fatG: 0 },
      ]},
      { id: 'm3b', name: 'Pechuga de pavo con verduras salteadas', time: '21:00', kcalTarget: 600, optionGroup: 'demo-og-laura-cena', optionLabel: 'Opción B', items: [
        { id: 'i6b', foodName: 'Pechuga de pavo', quantity: '150', unit: 'g', kcal: 165, proteinG: 34, carbsG: 0, fatG: 2 },
        { id: 'i7b', foodName: 'Verduras salteadas', quantity: '200', unit: 'g', kcal: 90, proteinG: 3, carbsG: 10, fatG: 4 },
      ]},
    ],
    supplements: [
      { id: 's1', name: 'Omega-3', dose: '1 cápsula', timing: 'Con la comida', visibleToClient: false },
    ],
    createdAt: Date.now() - 30 * 86400000, updatedAt: Date.now() - 10 * 86400000,
  },
}

// ── Versiones del plan (demo) ───────────────────────────────
// María: tres versiones que cuadran con DEMO_PLAN_CHANGES — la actual (1600 kcal),
// la de hace 26 días (1700) y la inicial (1800, todavía sin merienda).
function demoSnapshot(plan: DietPlan, over: { kcal: number; protein: number; dropMeal?: string }): PlanSnapshot {
  return {
    name: plan.name, kcal_target: over.kcal, protein_g: over.protein, carbs_g: plan.carbsG, fat_g: plan.fatG, fiber_g: plan.fiberG, advice: plan.advice,
    meals: plan.meals.filter(m => m.name !== over.dropMeal).map((m, i) => ({
      name: m.name, time: m.time, kcal_target: m.kcalTarget, sort_order: i, day_of_week: m.dayOfWeek ?? null, option_group: m.optionGroup ?? null,
      option_label: m.optionLabel ?? null, day_type: m.dayType ?? null,
      items: m.items.map((it, j) => ({ food_name: it.foodName, quantity: it.quantity, unit: it.unit, kcal: it.kcal, protein_g: it.proteinG, carbs_g: it.carbsG, fat_g: it.fatG, sort_order: j })),
    })),
    supplements: plan.supplements.map(s => ({ name: s.name, dose: s.dose, timing: s.timing, visible_to_client: s.visibleToClient })),
  }
}
const demoVersionRow = (n: number, daysBack: number, snapshot: PlanSnapshot, note: string | null): PlanVersionRow => ({
  id: `demo-ver-${n}`, plan_id: 'demo-plan-maria', client_id: 'demo-client-001', version_number: n, snapshot, note, restored_from: null,
  created_at: new Date(Date.now() - daysBack * 86400000).toISOString(), created_by: DEMO_NUTRICIONISTA_ID,
})
export const DEMO_PLAN_VERSIONS: Record<string, PlanVersionRow[]> = {
  'demo-client-001': [
    demoVersionRow(3, 12, demoSnapshot(DEMO_DIET_PLANS['demo-client-001'], { kcal: 1600, protein: 130 }), 'Peso estancado 2 semanas'),
    demoVersionRow(2, 26, demoSnapshot(DEMO_DIET_PLANS['demo-client-001'], { kcal: 1700, protein: 120 }), 'Bajada de peso más lenta de lo esperado'),
    demoVersionRow(1, 40, demoSnapshot(DEMO_DIET_PLANS['demo-client-001'], { kcal: 1800, protein: 120, dropMeal: 'Merienda' }), 'Versión inicial'),
  ],
}

// ── Peso corporal ───────────────────────────────────────────

// Cada array de "días atrás" va de más antiguo a más reciente, emparejado por
// índice con el array de pesos en el mismo orden — así el peso más reciente
// (índice más alto) es el último en el tiempo, sin necesidad de invertir nada.
export const DEMO_WEIGHTS: Record<string, WeightEntry[]> = {
  'demo-client-001': [42, 35, 28, 21, 14, 7, 2].map((d, i) => ({
    id: `w-maria-${i}`, clientId: 'demo-client-001', date: daysAgo(d), note: '',
    weightKg: [68, 67.2, 66.6, 65.8, 65.1, 64.5, 64][i],
  })),
  'demo-client-002': [56, 49, 42, 35, 28, 21, 14, 7].map((d, i) => ({
    id: `w-carlos-${i}`, clientId: 'demo-client-002', date: daysAgo(d), note: '',
    weightKg: [70, 70.6, 71.3, 72, 72.5, 73.1, 73.6, 74][i],
  })),
  // Laura: último pesaje hace 17 días — el Centro de control avisa de que lleva tiempo sin pesarse.
  'demo-client-003': [37, 27, 17].map((d, i) => ({
    id: `w-laura-${i}`, clientId: 'demo-client-003', date: daysAgo(d), note: '',
    weightKg: [75.4, 75.1, 75.2][i],
  })),
}

// María — dos ciclos registrados (ver CycleEntry): la ventana de 7 días
// antes de cada uno cae justo sobre un pesaje real (daysAgo 42 y 14), que es
// donde el gráfico de peso (WeightChart) sombrea la fase lútea — pensado
// para que la demo enseñe el caso real que motiva la feature (una subida
// de 0.7-0.8kg entre pesajes que no es grasa, es retención).
export const DEMO_CYCLES: Record<string, CycleEntry[]> = {
  'demo-client-001': [
    { id: 'cycle-maria-1', clientId: 'demo-client-001', startDate: daysAgo(35) },
    { id: 'cycle-maria-2', clientId: 'demo-client-001', startDate: daysAgo(7) },
  ],
}

// ── Check-ins diarios ───────────────────────────────────────

function buildCheckins(clientId: string, pattern: FollowedPlan[], startDaysAgo: number): DailyCheckin[] {
  return pattern.map((followedPlan, i) => {
    const d = startDaysAgo - i
    return {
      id: `c-${clientId}-${i}`, clientId, date: daysAgo(d), followedPlan,
      hunger: 2 + (i % 3), energy: 3 + (i % 2), mood: 3 + ((i + 1) % 2),
      waterL: 1.5 + (i % 4) * 0.3, notes: '',
    }
  })
}

export const DEMO_CHECKINS: Record<string, DailyCheckin[]> = {
  // María: constante, buena racha, adherencia alta. Diario digestivo sin nada reseñable.
  'demo-client-001': buildCheckins('demo-client-001',
    ['si', 'si', 'si', 'parcial', 'si', 'si', 'si', 'si', 'parcial', 'si', 'si', 'si'], 11)
    // Pasos que apunta ella misma: van subiendo poco a poco (la tarjeta «Pasos» enseña la media y el cambio).
    .map((c, i) => ({ ...c, steps: 6500 + i * 220 + (i % 3) * 300 }))
    .map((c, i, arr) => i === arr.length - 1 ? { ...c, bristolScale: 4, bloating: 0, abdominalPain: 0 } : c),
  // Carlos: adherencia media, algún día suelto. Diario digestivo con hinchazón/molestias
  // moderadas los últimos días — el tipo de patrón que el nutricionista quiere ver a tiempo.
  // Además, hambre alta y energía baja toda la última semana (alertas del Centro de control).
  'demo-client-002': buildCheckins('demo-client-002',
    ['si', 'parcial', 'si', 'no', 'si', 'parcial', 'si', 'si', 'no', 'parcial', 'si', 'si', 'si', 'parcial'], 13)
    .map((c, i) => ({ ...c, steps: i === 3 || i === 8 ? null : 5200 + (i % 4) * 600 }))
    .map((c, i, arr) => i === arr.length - 1 ? { ...c, bristolScale: 6, bloating: 2, abdominalPain: 1 } : c)
    .map((c, i, arr) => i >= arr.length - 7 ? { ...c, hunger: [4, 5, 4, 5, 4, 5, 5][i - (arr.length - 7)], energy: 2 } : c),
  // Laura: sin check-ins recientes — cliente en riesgo.
  'demo-client-003': buildCheckins('demo-client-003', ['parcial', 'no', 'si'], 10),
}

// ── Plantillas y recetario (demo, solo lectura/local) ──────

export const DEMO_DIET_TEMPLATES: DietTemplateRow[] = [
  {
    id: 'demo-tpl-001', nutricionista_id: DEMO_NUTRICIONISTA_ID, name: 'Pérdida de peso 1600 kcal',
    plan: {
      kcalTarget: 1600, proteinG: 130, carbsG: 150, fatG: 45,
      meta: { goal: 'perder_peso', dietTypes: ['alta en proteína'], styles: ['rápida', 'para táper'] },
      advice: 'Prioriza la proteína en cada comida y bebe al menos 2L de agua al día.',
      meals: [
        { name: 'Desayuno', time: '08:00', kcalTarget: 350, items: [
          { id: 'dt1i1', foodName: 'Yogur natural', quantity: '150', unit: 'g', kcal: '90', proteinG: '8', carbsG: '10', fatG: '2' },
          { id: 'dt1i2', foodName: 'Avena', quantity: '40', unit: 'g', kcal: '150', proteinG: '5', carbsG: '27', fatG: '3' },
        ]},
        { name: 'Comida', time: '14:00', kcalTarget: 550, items: [
          { id: 'dt1i3', foodName: 'Pechuga de pollo', quantity: '150', unit: 'g', kcal: '230', proteinG: '45', carbsG: '0', fatG: '5' },
          { id: 'dt1i4', foodName: 'Arroz integral', quantity: '60', unit: 'g', kcal: '210', proteinG: '5', carbsG: '44', fatG: '2' },
        ]},
        { name: 'Cena', time: '21:00', kcalTarget: 550, items: [
          { id: 'dt1i5', foodName: 'Salmón', quantity: '150', unit: 'g', kcal: '280', proteinG: '35', carbsG: '0', fatG: '15' },
          { id: 'dt1i6', foodName: 'Boniato asado', quantity: '150', unit: 'g', kcal: '130', proteinG: '2', carbsG: '30', fatG: '0' },
        ]},
      ],
      supplements: [{ name: 'Multivitamínico', dose: '1 cápsula', timing: 'Con el desayuno', visibleToClient: true }],
    },
  },
  {
    id: 'demo-tpl-002', nutricionista_id: DEMO_NUTRICIONISTA_ID, name: 'Volumen 2800 kcal',
    plan: {
      kcalTarget: 2800, proteinG: 180, carbsG: 320, fatG: 80,
      meta: { goal: 'ganar_masa', dietTypes: ['alta en proteína'], styles: ['cocina en lote', 'para táper'] },
      advice: 'Superávit calórico progresivo. No te saltes la merienda post-entreno.',
      meals: [
        { name: 'Desayuno', time: '07:30', kcalTarget: 600, items: [
          { id: 'dt2i1', foodName: 'Huevos revueltos', quantity: '3', unit: 'ud', kcal: '220', proteinG: '18', carbsG: '2', fatG: '15' },
          { id: 'dt2i2', foodName: 'Pan integral', quantity: '80', unit: 'g', kcal: '200', proteinG: '8', carbsG: '38', fatG: '2' },
        ]},
        { name: 'Post-entreno', time: '18:00', kcalTarget: 400, items: [
          { id: 'dt2i3', foodName: 'Batido de proteína', quantity: '1', unit: 'scoop', kcal: '120', proteinG: '24', carbsG: '3', fatG: '1' },
          { id: 'dt2i4', foodName: 'Plátano', quantity: '1', unit: 'ud', kcal: '100', proteinG: '1', carbsG: '27', fatG: '0' },
        ]},
      ],
      supplements: [
        { name: 'Proteína whey', dose: '1 scoop', timing: 'Post-entreno', visibleToClient: true },
        { name: 'Creatina', dose: '5g', timing: 'Cualquier momento', visibleToClient: true },
      ],
    },
  },
]

// Biblioteca de guías del nutricionista (ver GuidesManager.tsx / GuidesLibrary.tsx) —
// la ve todo su cliente, no es contenido por cliente.
export const DEMO_GUIDES: GuideRow[] = [
  {
    id: 'demo-guide-001', nutricionista_id: DEMO_NUTRICIONISTA_ID, sort_order: 0, created_at: '',
    emoji: '✋', title: 'Guía visual de raciones con la palma de la mano',
    body: `Sin báscula, sin complicarte: usa tu propia mano como referencia rápida.

🥩 Proteína (carne, pescado, tofu): 1 palma de tu mano, grosor de la palma.
🍚 Carbohidratos (arroz, pasta, patata): 1 puño cerrado.
🥑 Grasas (aceite, frutos secos, aguacate): 1 pulgar entero.
🥦 Verdura: 2 puños, o más — aquí no hay límite.

No es exacto al gramo, pero para el día a día (comer fuera, no tener báscula a mano) es más que suficiente.`,
  },
  {
    id: 'demo-guide-002', nutricionista_id: DEMO_NUTRICIONISTA_ID, sort_order: 1, created_at: '',
    emoji: '🏷️', title: 'Cómo elegir un buen pan o yogur en el súper',
    body: `PAN
Mira la lista de ingredientes, no la palabra "integral" del envase:
- El primer ingrediente debe ser harina integral (no "harina de trigo" a secas).
- Cuantos menos ingredientes, mejor — pan, agua, sal, levadura es lo ideal.
- Desconfía de "pan multicereales" con azúcar o jarabes en los primeros puestos.

YOGUR
- Busca que ponga simplemente "leche y fermentos" — nada más.
- Los "yogures 0%" a veces compensan el sabor con más azúcar: mira azúcares en la etiqueta, no solo "0% grasa".
- El yogur griego natural suele tener más proteína y menos aditivos que los de sabores.`,
  },
  {
    id: 'demo-guide-003', nutricionista_id: DEMO_NUTRICIONISTA_ID, sort_order: 2, created_at: '',
    emoji: '🧺', title: 'Batch cooking: cocina 2 horas para toda la semana',
    body: `1. Elige 2-3 proteínas (pollo, legumbre, pescado) y 2 carbohidratos (arroz, patata) para toda la semana.
2. Cocina las bases por separado, sin mezclar aún con las salsas — así puedes combinarlas de formas distintas cada día.
3. Verdura: mitad cruda para ensaladas, mitad asada/salteada — se conserva mejor y da variedad.
4. Reparte en tarteras por ración justo después de cocinar, cuando aún está caliente pero no hirviendo.
5. Congela lo que no vayas a comer en 3-4 días — la nevera no aguanta bien más que eso.

Con esto tienes comidas listas de lunes a viernes en una sola sesión de cocina el domingo.`,
  },
]

// "¿Vas a comer fuera?" personalizado por Alex (en vez del genérico de
// eatingOutGuides.ts) — demuestra que, en cuanto el nutricionista crea sus
// propias guías (EatingOutGuidesManager.tsx), esas sustituyen a las de
// serie en el portal del cliente.
export const DEMO_EATING_OUT_GUIDES: EatingOutGuideRow[] = [
  {
    id: 'demo-eo-001', nutricionista_id: DEMO_NUTRICIONISTA_ID, sort_order: 0, created_at: '',
    emoji: '🍝', label: 'Italiano',
    tips: [
      'Pasta con tomate, marisco o verduras antes que salsas cremosas — si tienes dudas, pregúntame antes de pedir el plato.',
      'Una ración de proteína (pollo, pescado, o un carpaccio) como entrante ayuda a no llegar con demasiada hambre a la pasta.',
      'El pan de la cesta no hace falta terminarlo — pide que lo retiren si ya vas servido.',
    ],
  },
  {
    id: 'demo-eo-002', nutricionista_id: DEMO_NUTRICIONISTA_ID, sort_order: 1, created_at: '',
    emoji: '🍣', label: 'Japonés',
    tips: [
      'Sashimi y nigiri son la opción más ligera — cuidado con los rolls tempurizados o con salsas dulces.',
      'El edamame de entrante sacia y aporta proteína vegetal antes del plato principal.',
      'No hace falta empapar cada pieza en soja — con mojar la punta ya tienes sabor de sobra.',
    ],
  },
  {
    id: 'demo-eo-003', nutricionista_id: DEMO_NUTRICIONISTA_ID, sort_order: 2, created_at: '',
    emoji: '🍤', label: 'Tapeo',
    tips: [
      'Prioriza marisco, pescado a la plancha, jamón o tortilla antes que fritos — un par están bien, no hace falta que sea toda la mesa.',
      'Comparte raciones en vez de pedir individual, es lo normal en tapeo y ayuda a moderar sin que se note.',
      'Ojo con el alcohol entre tapa y tapa: sube las calorías más rápido de lo que parece.',
    ],
  },
]

export const DEMO_RECIPES: RecipeRow[] = [
  {
    id: 'demo-recipe-system-001', nutricionista_id: null, name: 'Bowl de avena con plátano y almendras', created_at: '', allergens: ['lactosa', 'frutos_secos'], servings: 1, meal_type: 'desayuno', tags: ['rápida'], prep_minutes: 5, diet_types: ['vegetariana'],
    photo_url: placeholderPhoto('Bowl avena', '#c98a2b'), steps: null,
    items: [
      { id: 'pr1-1', foodName: 'Avena', quantity: '50', unit: 'g', kcal: '195', proteinG: '8.5', carbsG: '33', fatG: '3.5', fiberG: '5.1', sugarG: '0.5', sodiumMg: '1', saturatedFatG: '0.7', calciumMg: '27', ironMg: '2.2', zincMg: '2' },
      { id: 'pr1-2', foodName: 'Plátano', quantity: '100', unit: 'g', kcal: '89', proteinG: '1.1', carbsG: '23', fatG: '0.3', fiberG: '2.6', sugarG: '12.2', sodiumMg: '1', saturatedFatG: '0.1', calciumMg: '5', ironMg: '0.3', zincMg: '0.2' },
      { id: 'pr1-3', foodName: 'Almendras', quantity: '15', unit: 'g', kcal: '87', proteinG: '3.2', carbsG: '3.3', fatG: '7.5', fiberG: '1.9', sugarG: '0.7', sodiumMg: '0.2', saturatedFatG: '0.6', calciumMg: '40', ironMg: '0.6', zincMg: '0.5' },
      { id: 'pr1-4', foodName: 'Yogur griego', quantity: '150', unit: 'g', kcal: '146', proteinG: '13.5', carbsG: '6', fatG: '7.5', fiberG: '0', sugarG: '6', sodiumMg: '54', saturatedFatG: '4.8', calciumMg: '165', ironMg: '0.2', zincMg: '0.8' },
    ],
  },
  {
    id: 'demo-recipe-system-002', nutricionista_id: null, name: 'Pollo con arroz integral y brócoli', created_at: '', meal_type: 'comida', tags: ['batch cooking', 'táper', 'horno'], prep_minutes: 30, servings: 2, allergens: [],
    photo_url: placeholderPhoto('Pollo arroz', '#4a7a3d'), steps: '1. Cuece el arroz integral. 2. Dora el pollo en tacos con un poco de aceite. 3. Añade el brócoli al vapor y mezcla.',
    items: [
      { id: 'pr2-1', foodName: 'Pechuga de pollo', quantity: '150', unit: 'g', kcal: '248', proteinG: '46.5', carbsG: '0', fatG: '5.4', fiberG: '0', sugarG: '0', sodiumMg: '111', saturatedFatG: '1.5', calciumMg: '9', ironMg: '0.6', zincMg: '1.1' },
      { id: 'pr2-2', foodName: 'Arroz integral (cocido)', quantity: '150', unit: 'g', kcal: '167', proteinG: '3.9', carbsG: '34.5', fatG: '1.4', fiberG: '2.7', sugarG: '0.3', sodiumMg: '3', saturatedFatG: '0.3', calciumMg: '6', ironMg: '0.6', zincMg: '0.9' },
      { id: 'pr2-3', foodName: 'Brócoli', quantity: '150', unit: 'g', kcal: '51', proteinG: '4.2', carbsG: '10.5', fatG: '0.6', fiberG: '3.9', sugarG: '2.6', sodiumMg: '50', saturatedFatG: '0.2', calciumMg: '71', ironMg: '1.1', zincMg: '0.6' },
      { id: 'pr2-4', foodName: 'Aceite de oliva', quantity: '10', unit: 'g', kcal: '88', proteinG: '0', carbsG: '0', fatG: '10', fiberG: '0', sugarG: '0', sodiumMg: '0', saturatedFatG: '1.4', calciumMg: '0.1', ironMg: '0.1', zincMg: '0' },
    ],
  },
  {
    id: 'demo-recipe-system-003', nutricionista_id: null, name: 'Boloñesa de pasta integral con carne', created_at: '', allergens: ['gluten'], servings: 4, meal_type: 'comida', tags: ['batch cooking'],
    photo_url: placeholderPhoto('Boloñesa', '#b5573d'),
    steps: '1. Pica la cebolla y sofríela en el aceite de oliva a fuego medio hasta que esté transparente.\n2. Añade la ternera picada y dora bien, deshaciendo los grumos.\n3. Incorpora el tomate triturado, sazona y cuece 15-20 min a fuego bajo.\n4. Mientras, cuece la pasta integral según el envase.\n5. Mezcla la pasta con la salsa y sirve.',
    items: [
      { id: 'pr3-1', foodName: 'Pasta integral (cocida)', quantity: '200', unit: 'g', kcal: '248', proteinG: '10.6', carbsG: '50', fatG: '2.2', fiberG: '9', sugarG: '1.4', sodiumMg: '6', saturatedFatG: '0.4', calciumMg: '26', ironMg: '2.6', zincMg: '2' },
      { id: 'pr3-2', foodName: 'Ternera magra (picada)', quantity: '150', unit: 'g', kcal: '258', proteinG: '40.5', carbsG: '0', fatG: '10.5', fiberG: '0', sugarG: '0', sodiumMg: '98', saturatedFatG: '4.5', calciumMg: '12', ironMg: '3.2', zincMg: '6' },
      { id: 'pr3-3', foodName: 'Tomate (triturado)', quantity: '200', unit: 'g', kcal: '36', proteinG: '1.8', carbsG: '7.8', fatG: '0.4', fiberG: '2.4', sugarG: '5.2', sodiumMg: '10', saturatedFatG: '0', calciumMg: '20', ironMg: '0.6', zincMg: '0.4' },
      { id: 'pr3-4', foodName: 'Cebolla', quantity: '50', unit: 'g', kcal: '20', proteinG: '0.6', carbsG: '4.7', fatG: '0.1', fiberG: '0.9', sugarG: '2.1', sodiumMg: '2', saturatedFatG: '0', calciumMg: '12', ironMg: '0.1', zincMg: '0.1' },
      { id: 'pr3-5', foodName: 'Aceite de oliva', quantity: '10', unit: 'g', kcal: '88', proteinG: '0', carbsG: '0', fatG: '10', fiberG: '0', sugarG: '0', sodiumMg: '0', saturatedFatG: '1.4', calciumMg: '0.1', ironMg: '0.1', zincMg: '0' },
    ],
  },
  {
    id: 'demo-recipe-system-004', nutricionista_id: null, name: 'Boloñesa de pasta integral con tofu (plant-based)', created_at: '', meal_type: 'cena', tags: ['vegana'], prep_minutes: 25, diet_types: ['vegana'], allergens: ['gluten', 'soja'],
    photo_url: placeholderPhoto('Boloñesa tofu', '#7a8a3d'), steps: null,
    items: [
      { id: 'pr4-1', foodName: 'Pasta integral (cocida)', quantity: '200', unit: 'g', kcal: '248', proteinG: '10.6', carbsG: '50', fatG: '2.2', fiberG: '9', sugarG: '1.4', sodiumMg: '6', saturatedFatG: '0.4', calciumMg: '26', ironMg: '2.6', zincMg: '2' },
      { id: 'pr4-2', foodName: 'Tofu (desmenuzado)', quantity: '200', unit: 'g', kcal: '152', proteinG: '16', carbsG: '3.8', fatG: '9.6', fiberG: '0.6', sugarG: '1.2', sodiumMg: '14', saturatedFatG: '1.4', calciumMg: '700', ironMg: '10.8', zincMg: '1.6' },
      { id: 'pr4-3', foodName: 'Tomate (triturado)', quantity: '200', unit: 'g', kcal: '36', proteinG: '1.8', carbsG: '7.8', fatG: '0.4', fiberG: '2.4', sugarG: '5.2', sodiumMg: '10', saturatedFatG: '0', calciumMg: '20', ironMg: '0.6', zincMg: '0.4' },
      { id: 'pr4-4', foodName: 'Cebolla', quantity: '50', unit: 'g', kcal: '20', proteinG: '0.6', carbsG: '4.7', fatG: '0.1', fiberG: '0.9', sugarG: '2.1', sodiumMg: '2', saturatedFatG: '0', calciumMg: '12', ironMg: '0.1', zincMg: '0.1' },
      { id: 'pr4-5', foodName: 'Aceite de oliva', quantity: '10', unit: 'g', kcal: '88', proteinG: '0', carbsG: '0', fatG: '10', fiberG: '0', sugarG: '0', sodiumMg: '0', saturatedFatG: '1.4', calciumMg: '0.1', ironMg: '0.1', zincMg: '0' },
    ],
  },
  {
    id: 'demo-recipe-system-005', nutricionista_id: null, name: 'Ensalada de garbanzos con aguacate', created_at: '', meal_type: 'cena', tags: ['rápida', 'sin horno'], prep_minutes: 10, diet_types: ['vegana', 'sin gluten'], allergens: [],
    photo_url: placeholderPhoto('Ens. garbanzos', '#6b8f3f'), steps: null,
    items: [
      { id: 'pr5-1', foodName: 'Garbanzos (cocidos)', quantity: '150', unit: 'g', kcal: '246', proteinG: '13.5', carbsG: '40.5', fatG: '3.9', fiberG: '11.4', sugarG: '7.2', sodiumMg: '11', saturatedFatG: '0.5', calciumMg: '74', ironMg: '4.4', zincMg: '2.3' },
      { id: 'pr5-2', foodName: 'Espinacas', quantity: '50', unit: 'g', kcal: '12', proteinG: '1.5', carbsG: '1.8', fatG: '0.2', fiberG: '1.1', sugarG: '0.2', sodiumMg: '40', saturatedFatG: '0.1', calciumMg: '50', ironMg: '1.4', zincMg: '0.3' },
      { id: 'pr5-3', foodName: 'Zanahoria', quantity: '80', unit: 'g', kcal: '33', proteinG: '0.7', carbsG: '8', fatG: '0.2', fiberG: '2.2', sugarG: '3.8', sodiumMg: '55', saturatedFatG: '0.1', calciumMg: '26', ironMg: '0.2', zincMg: '0.2' },
      { id: 'pr5-4', foodName: 'Aguacate', quantity: '50', unit: 'g', kcal: '80', proteinG: '1', carbsG: '4.3', fatG: '7.5', fiberG: '3.4', sugarG: '0.4', sodiumMg: '4', saturatedFatG: '1.1', calciumMg: '6', ironMg: '0.3', zincMg: '0.3' },
      { id: 'pr5-5', foodName: 'Aceite de oliva', quantity: '10', unit: 'g', kcal: '88', proteinG: '0', carbsG: '0', fatG: '10', fiberG: '0', sugarG: '0', sodiumMg: '0', saturatedFatG: '1.4', calciumMg: '0.1', ironMg: '0.1', zincMg: '0' },
    ],
  },
  {
    id: 'demo-recipe-001', nutricionista_id: DEMO_NUTRICIONISTA_ID, name: 'Bowl de avena con fruta', created_at: '', allergens: ['lactosa'], servings: 1, meal_type: 'desayuno', tags: ['rápida', 'batidora'], prep_minutes: 5, diet_types: ['vegetariana'], in_recipe_book: true, photo_url: null,
    steps: '1. Pon la avena en un bol con el yogur natural.\n2. Añade los arándanos por encima.\n3. Termina con un chorrito de miel.',
    items: [
      { id: 'dr1i1', foodName: 'Avena', quantity: '40', unit: 'g', kcal: '150', proteinG: '5', carbsG: '27', fatG: '3' },
      { id: 'dr1i2', foodName: 'Yogur natural', quantity: '150', unit: 'g', kcal: '90', proteinG: '8', carbsG: '10', fatG: '2' },
      { id: 'dr1i3', foodName: 'Arándanos', quantity: '50', unit: 'g', kcal: '30', proteinG: '0', carbsG: '7', fatG: '0' },
      { id: 'dr1i4', foodName: 'Miel', quantity: '10', unit: 'g', kcal: '30', proteinG: '0', carbsG: '8', fatG: '0' },
    ],
  },
  {
    id: 'demo-recipe-002', nutricionista_id: DEMO_NUTRICIONISTA_ID, name: 'Pollo con arroz y verduras', created_at: '', allergens: [], servings: 2, meal_type: 'comida', tags: ['batch cooking'], prep_minutes: 35, diet_types: ['alta en proteína'], in_recipe_book: true,
    photo_url: placeholderPhoto('Pollo arroz', '#3f6d8f'),
    steps: '1. Cuece el arroz integral según las instrucciones del paquete.\n2. Salpimienta la pechuga de pollo y hazla a la plancha 4-5 minutos por cada lado.\n3. Cuece la verdura al vapor 8-10 minutos, hasta que esté tierna pero crujiente.\n4. Sirve el pollo troceado sobre el arroz, con la verdura al lado.',
    items: [
      { id: 'dr2i1', foodName: 'Pechuga de pollo', quantity: '150', unit: 'g', kcal: '230', proteinG: '45', carbsG: '0', fatG: '5' },
      { id: 'dr2i2', foodName: 'Arroz integral', quantity: '60', unit: 'g', kcal: '210', proteinG: '5', carbsG: '44', fatG: '2' },
      { id: 'dr2i3', foodName: 'Verdura al vapor', quantity: '200', unit: 'g', kcal: '60', proteinG: '3', carbsG: '12', fatG: '0' },
    ],
  },
]

// ── Fotos de progreso ───────────────────────────────────────

export const DEMO_PHOTOS: Record<string, ProgressPhotoSession[]> = {
  // Dos sesiones para que el comparador antes/después y la Línea de vida
  // clínica (HealthTimeline) tengan algo real que mostrar en la demo.
  'demo-client-001': [
    {
      id: 'ph-maria-2', clientId: 'demo-client-001', date: daysAgo(5),
      frontUrl: placeholderPhoto('Frontal', '#c9748f'),
      sideUrl: placeholderPhoto('Perfil', '#d99aad'),
      backUrl: placeholderPhoto('Espalda', '#b25a76'),
      note: 'Mes 3 del plan',
    },
    {
      id: 'ph-maria-1', clientId: 'demo-client-001', date: daysAgo(90),
      frontUrl: placeholderPhoto('Frontal · inicio', '#e0b8c4'),
      sideUrl: placeholderPhoto('Perfil · inicio', '#ecd0d9'),
      backUrl: placeholderPhoto('Espalda · inicio', '#d49fae'),
      note: 'Día 1 del plan',
    },
  ],
  // Dos sesiones para poder mostrar el comparador antes/después: la primera
  // (hace 60 días, al empezar el plan) y la más reciente (hace 14 días).
  'demo-client-002': [
    {
      id: 'ph-carlos-2', clientId: 'demo-client-002', date: daysAgo(14),
      frontUrl: placeholderPhoto('Frontal', '#3f7d4f'),
      sideUrl: placeholderPhoto('Perfil', '#8fae6c'),
      backUrl: placeholderPhoto('Espalda', '#1a6038'),
      note: 'Semana 8 del plan',
    },
    {
      id: 'ph-carlos-1', clientId: 'demo-client-002', date: daysAgo(60),
      frontUrl: placeholderPhoto('Frontal · inicio', '#9c8a5c'),
      sideUrl: placeholderPhoto('Perfil · inicio', '#b5a374'),
      backUrl: placeholderPhoto('Espalda · inicio', '#8a7a4e'),
      note: 'Día 1 del plan',
    },
  ],
  'demo-client-003': [],
}

// ── Diario de comidas ───────────────────────────────────────

function mealPlaceholder(label: string, color: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="${color}"/><text x="50%" y="50%" font-family="sans-serif" font-size="15" fill="#fff" text-anchor="middle" dominant-baseline="middle">${label}</text></svg>`
  return `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`
}

export const DEMO_MEAL_LOGS: Record<string, MealLog[]> = {
  'demo-client-001': [
    { id: 'ml-maria-1', clientId: 'demo-client-001', date: daysAgo(0), mealName: 'Desayuno', note: 'Con arándanos de más, se me fue la mano 😄',
      photoUrl: mealPlaceholder('Desayuno', '#3f7d4f'), createdAt: Date.now() - 3 * 3600000 },
    { id: 'ml-maria-2', clientId: 'demo-client-001', date: daysAgo(1), mealName: 'Comida', note: '',
      photoUrl: mealPlaceholder('Comida', '#8fae6c'), createdAt: Date.now() - 27 * 3600000 },
    // Un producto escaneado (fuera del plan): así se ve en la demo el balance del día con extras.
    { id: 'ml-maria-3', clientId: 'demo-client-001', date: daysAgo(0), mealName: 'Galletas María', photoUrl: null, createdAt: Date.now() - 2 * 3600000,
      note: '40 g · 192 kcal · P 2,6 g · C 28 g · G 7,3 g (producto escaneado, Open Food Facts)' },
  ],
  'demo-client-002': [
    { id: 'ml-carlos-1', clientId: 'demo-client-002', date: daysAgo(0), mealName: 'Post-entreno', note: 'Batido + plátano justo al salir del gym',
      photoUrl: mealPlaceholder('Post-entreno', '#1a6038'), createdAt: Date.now() - 5 * 3600000 },
  ],
  'demo-client-003': [],
}

// ── Citas ───────────────────────────────────────────────────

function daysFromNow(n: number, hour: number, minute = 0): Date {
  const d = new Date()
  d.setDate(d.getDate() + n)
  d.setHours(hour, minute, 0, 0)
  return d
}

export const DEMO_APPOINTMENTS: Appointment[] = [
  {
    id: 'apt-demo-1', nutricionistaId: DEMO_NUTRICIONISTA_ID, clientId: 'demo-client-001',
    title: 'Consulta de seguimiento', startAt: daysFromNow(0, 10).toISOString(), endAt: daysFromNow(0, 10, 30).toISOString(),
    status: 'confirmada', notes: '', recurring: null, videoLink: 'https://meet.google.com/demo-consulta',
  },
  {
    id: 'apt-demo-2', nutricionistaId: DEMO_NUTRICIONISTA_ID, clientId: 'demo-client-002',
    title: 'Cita solicitada por Carlos', startAt: daysFromNow(2, 18).toISOString(), endAt: daysFromNow(2, 18, 30).toISOString(),
    status: 'pendiente', notes: '', recurring: null, videoLink: null,
  },
  {
    id: 'apt-demo-3', nutricionistaId: DEMO_NUTRICIONISTA_ID, clientId: 'demo-client-003',
    title: 'Primera consulta', startAt: daysFromNow(-1, 11).toISOString(), endAt: daysFromNow(-1, 11, 45).toISOString(),
    status: 'completada', notes: '', recurring: null, videoLink: null,
  },
]

// ── Cuestionario de salud ───────────────────────────────────

export const DEMO_ANAMNESIS: Record<string, Record<string, string>> = {
  'demo-client-001': {
    motivo: 'Perder peso de forma sostenible antes de la boda de mi hermana en junio.',
    condiciones: 'Ninguna diagnosticada.',
    medicacion: 'Ninguna.',
    actividad: 'Ligera (1-3 días/semana)',
    sueno: '7',
    agua: '1.5',
    dietas_previas: 'Probé keto un par de meses, perdí peso pero lo recuperé al dejarlo.',
    habitos: 'Alguna copa de vino el fin de semana.',
    'demo-q1': 'no', 'demo-q2': '4', 'demo-q3': 'Comida',
  },
  'demo-client-002': {
    motivo: 'Ganar masa muscular de forma limpia, sin pasarme de grasa.',
    actividad: 'Alta (6-7 días/semana)',
    sueno: '8',
    agua: '3',
  },
  // Laura toma Sintrom — su plan ya incluye espárragos (ricos en vitamina K),
  // así que al abrir su editor de dieta se ve la alerta fármaco-nutriente
  // (ver drugNutrientInteractions.ts) sin tener que montar un caso nuevo.
  'demo-client-003': {
    motivo: 'Mejorar hábitos generales de alimentación.',
    condiciones: 'Trombosis venosa profunda (pierna izquierda) hace 2 años.',
    medicacion: 'Sintrom (acenocumarol) — anticoagulante desde la trombosis. Revisión de INR mensual con su médico.',
    actividad: 'Sedentario (poco o ningún ejercicio)',
    sueno: '6',
    agua: '1',
  },
}

// ── Facturación ─────────────────────────────────────────────

function periodMonthsAgo(n: number): string {
  const d = new Date()
  d.setMonth(d.getMonth() - n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export const DEMO_INVOICES: Record<string, InvoiceRow[]> = {
  'demo-client-001': [
    { id: 'inv-maria-1', nutricionista_id: DEMO_NUTRICIONISTA_ID, client_id: 'demo-client-001', period: periodMonthsAgo(0), amount: 45, status: 'pendiente', created_at: new Date().toISOString() },
    { id: 'inv-maria-2', nutricionista_id: DEMO_NUTRICIONISTA_ID, client_id: 'demo-client-001', period: periodMonthsAgo(1), amount: 45, status: 'pagado', created_at: new Date(Date.now() - 30 * 86400000).toISOString() },
  ],
  'demo-client-002': [
    { id: 'inv-carlos-1', nutricionista_id: DEMO_NUTRICIONISTA_ID, client_id: 'demo-client-002', period: periodMonthsAgo(0), amount: 60, status: 'pagado', created_at: new Date().toISOString() },
  ],
  'demo-client-003': [],
}

// ── Encuestas recurrentes ───────────────────────────────────

function weeksAgo(n: number): Date {
  const d = new Date()
  d.setDate(d.getDate() - n * 7)
  return d
}

export const DEMO_CUSTOM_SURVEYS: CustomSurveyRow[] = [
  {
    id: 'demo-survey-weekly', nutricionista_id: DEMO_NUTRICIONISTA_ID, name: 'Seguimiento semanal',
    frequency: 'weekly', active: true, created_at: new Date(Date.now() - 60 * 86400000).toISOString(),
    questions: [
      { id: 'sw-q1', label: '¿Cómo te has sentido esta semana en general?', type: 'text' },
      { id: 'sw-q2', label: '¿Ha habido algún obstáculo con el plan?', type: 'text' },
      { id: 'sw-q3', label: 'Energía media esta semana', type: 'scale', required: true },
      { id: 'sw-q4', label: '¿Has seguido el plan de comidas esta semana?', type: 'yesno', required: true },
    ],
  },
  {
    id: 'demo-survey-monthly', nutricionista_id: DEMO_NUTRICIONISTA_ID, name: 'Revisión mensual',
    frequency: 'monthly', active: true, created_at: new Date(Date.now() - 90 * 86400000).toISOString(),
    questions: [
      { id: 'sm-q1', label: '¿Cómo valoras tu progreso este mes?', type: 'scale', required: true },
      { id: 'sm-q2', label: 'Cuéntanos por qué', type: 'text' },
      { id: 'sm-q3', label: '¿Qué quieres priorizar el próximo mes?', type: 'choice', options: ['Alimentación', 'Entrenamiento', 'Descanso', 'Constancia'] },
    ],
  },
]

export const DEMO_SURVEY_RESPONSES: Record<string, SurveyResponseRow[]> = {
  'demo-client-001': [
    {
      id: 'demo-sr-1', survey_id: 'demo-survey-weekly', client_id: 'demo-client-001',
      period_key: periodKeyFor('weekly', weeksAgo(1)), submitted_at: weeksAgo(1).toISOString(),
      answers: {
        'sw-q1': 'Bien, con más energía que la semana pasada.', 'sw-q2': 'Una cena familiar el sábado, pero por lo demás bien.',
        'sw-q3': '7', 'sw-q4': 'si',
      },
    },
    {
      id: 'demo-sr-2', survey_id: 'demo-survey-weekly', client_id: 'demo-client-001',
      period_key: periodKeyFor('weekly', weeksAgo(2)), submitted_at: weeksAgo(2).toISOString(),
      answers: { 'sw-q1': 'Algo cansada, semana de mucho trabajo.', 'sw-q2': 'Ninguno relevante.', 'sw-q3': '5', 'sw-q4': 'si' },
    },
    {
      id: 'demo-sr-3', survey_id: 'demo-survey-monthly', client_id: 'demo-client-001',
      period_key: periodMonthsAgo(1), submitted_at: new Date(Date.now() - 30 * 86400000).toISOString(),
      answers: { 'sm-q1': '8', 'sm-q2': 'Muy contenta con la bajada de peso.', 'sm-q3': 'Alimentación' },
    },
  ],
  'demo-client-002': [
    {
      id: 'demo-sr-4', survey_id: 'demo-survey-weekly', client_id: 'demo-client-002',
      period_key: periodKeyFor('weekly', weeksAgo(1)), submitted_at: weeksAgo(1).toISOString(),
      answers: { 'sw-q1': 'Muy bien, entrenando fuerte.', 'sw-q2': 'Ninguno.', 'sw-q3': '9', 'sw-q4': 'si' },
    },
  ],
  'demo-client-003': [],
}

// ── Analíticas de sangre ─────────────────────────────────────

export const DEMO_BLOOD_MARKERS: Record<string, BloodMarkerRow[]> = {
  'demo-client-001': [
    { id: 'demo-bm-1', client_id: 'demo-client-001', date: daysAgo(20), marker_key: 'glucosa', value: 92, created_at: '' },
    { id: 'demo-bm-2', client_id: 'demo-client-001', date: daysAgo(20), marker_key: 'colesterol_total', value: 215, created_at: '' },
    { id: 'demo-bm-3', client_id: 'demo-client-001', date: daysAgo(20), marker_key: 'ldl', value: 128, created_at: '' },
    { id: 'demo-bm-4', client_id: 'demo-client-001', date: daysAgo(20), marker_key: 'hdl', value: 52, created_at: '' },
    { id: 'demo-bm-5', client_id: 'demo-client-001', date: daysAgo(20), marker_key: 'trigliceridos', value: 98, created_at: '' },
    { id: 'demo-bm-6', client_id: 'demo-client-001', date: daysAgo(20), marker_key: 'vitamina_d', value: 18, created_at: '' },
    // Extracción anterior — para que la comparativa histórica (HoloRangeBar)
    // tenga algo real que mostrar en la demo, no solo el valor actual.
    { id: 'demo-bm-14', client_id: 'demo-client-001', date: daysAgo(110), marker_key: 'glucosa', value: 101, created_at: '' },
    { id: 'demo-bm-15', client_id: 'demo-client-001', date: daysAgo(110), marker_key: 'colesterol_total', value: 232, created_at: '' },
    { id: 'demo-bm-16', client_id: 'demo-client-001', date: daysAgo(110), marker_key: 'ldl', value: 141, created_at: '' },
  ],
  'demo-client-002': [
    { id: 'demo-bm-7', client_id: 'demo-client-002', date: daysAgo(35), marker_key: 'got_ast', value: 68, created_at: '' },
    { id: 'demo-bm-8', client_id: 'demo-client-002', date: daysAgo(35), marker_key: 'gpt_alt', value: 74, created_at: '' },
    { id: 'demo-bm-9', client_id: 'demo-client-002', date: daysAgo(35), marker_key: 'glucosa', value: 88, created_at: '' },
  ],
  'demo-client-003': [
    { id: 'demo-bm-10', client_id: 'demo-client-003', date: daysAgo(10), marker_key: 'hierro', value: 48, created_at: '' },
    { id: 'demo-bm-11', client_id: 'demo-client-003', date: daysAgo(10), marker_key: 'vitamina_d', value: 22, created_at: '' },
    { id: 'demo-bm-12', client_id: 'demo-client-003', date: daysAgo(10), marker_key: 'glucosa', value: 85, created_at: '' },
    { id: 'demo-bm-13', client_id: 'demo-client-003', date: daysAgo(10), marker_key: 'colesterol_total', value: 178, created_at: '' },
  ],
}

// ── Notas clínicas del profesional ─────────────────────────
// Historial cronológico y visible para el cliente (distinto de notes, la
// nota privada) — alimenta la Línea de Vida Clínica (HealthTimeline).
export const DEMO_CLINICAL_NOTES: Record<string, ClinicalNote[]> = {
  'demo-client-001': [
    {
      id: 'demo-note-1', clientId: 'demo-client-001', date: daysAgo(19),
      note: 'Revisamos la analítica: colesterol total y LDL algo elevados. Ajustamos la pauta — más fibra soluble (avena, legumbres) y menos grasa saturada. Vitamina D baja, valorar suplementación en la próxima revisión.',
      createdAt: Date.now() - 19 * 86400000,
    },
    {
      id: 'demo-note-2', clientId: 'demo-client-001', date: daysAgo(3),
      note: 'Muy buena evolución con la nueva pauta — sigue así. Seguimos con hidratación y fuentes de proteína como prioridad esta semana.',
      createdAt: Date.now() - 3 * 86400000,
    },
  ],
  'demo-client-002': [
    {
      id: 'demo-note-3', clientId: 'demo-client-002', date: daysAgo(30),
      note: 'Transaminasas ligeramente elevadas — reducimos ultraprocesados y azúcar, aumentamos verdura. A vigilar en la siguiente analítica.',
      createdAt: Date.now() - 30 * 86400000,
    },
  ],
  'demo-client-003': [],
}

/**
 * Fases de ejemplo para la demo, en fechas relativas a hoy para que siempre haya una en curso: María va por la primera
 * de dos y Carlos tiene una que termina esta semana (así sale el aviso en el Centro de control).
 */
export function demoPlanPhases(todayISO: string): PlanPhase[] {
  const add = (days: number) => new Date(new Date(`${todayISO}T00:00:00Z`).getTime() + days * 86400000).toISOString().slice(0, 10)
  return [
    { id: 'demo-phase-1', clientId: 'demo-client-001', name: 'Definición', description: 'Déficit moderado y mucha proteína: aquí se baja grasa sin perder músculo.', startDate: add(-10), endDate: add(17), templateId: 'demo-tpl-001' },
    { id: 'demo-phase-2', clientId: 'demo-client-001', name: 'Mantenimiento', description: 'Subimos calorías para estabilizar el peso antes de empezar otra fase.', startDate: add(18), endDate: add(31), templateId: 'demo-tpl-002', autoApply: true },
    { id: 'demo-phase-3', clientId: 'demo-client-002', name: 'Volumen', description: 'Superávit controlado para ganar masa.', startDate: add(-25), endDate: add(2), templateId: 'demo-tpl-002' },
  ]
}

/** Medidas de ejemplo para la demo (fechas relativas a hoy). La métrica «Pliegue tricipital» está oculta al cliente a propósito. */
export const DEMO_METRIC_DEFS: MetricDefinition[] = [
  { id: 'demo-metric-fat', key: 'body_fat_pct', name: '% grasa corporal', unit: '%', clientVisible: true, sortOrder: 0 },
  { id: 'demo-metric-waist', key: 'waist_cm', name: 'Cintura', unit: 'cm', clientVisible: true, sortOrder: 1 },
  { id: 'demo-metric-hip', key: 'hip_cm', name: 'Cadera', unit: 'cm', clientVisible: true, sortOrder: 2 },
  { id: 'demo-metric-chest', key: 'chest_cm', name: 'Pecho', unit: 'cm', clientVisible: true, sortOrder: 3 },
  { id: 'demo-metric-arm', key: 'arm_cm', name: 'Brazo', unit: 'cm', clientVisible: true, sortOrder: 4 },
  { id: 'demo-metric-thigh', key: 'thigh_cm', name: 'Muslo', unit: 'cm', clientVisible: true, sortOrder: 5 },
  { id: 'demo-metric-fold', key: null, name: 'Pliegue tricipital', unit: 'mm', clientVisible: false, sortOrder: 6 },
]

export function demoBodyMetrics(todayISO: string): MetricValue[] {
  const add = (days: number) => new Date(new Date(`${todayISO}T00:00:00Z`).getTime() + days * 86400000).toISOString().slice(0, 10)
  const rows: [string, number, number][] = [
    ['demo-metric-fat', -56, 29.4], ['demo-metric-fat', -28, 28.1], ['demo-metric-fat', -2, 26.8],
    ['demo-metric-waist', -56, 84], ['demo-metric-waist', -28, 82], ['demo-metric-waist', -2, 79.5],
    ['demo-metric-hip', -56, 104], ['demo-metric-hip', -28, 103], ['demo-metric-hip', -2, 101.5],
    ['demo-metric-fold', -28, 22], ['demo-metric-fold', -2, 20],
  ]
  return rows.map(([metricId, days, value], i) => ({ id: `demo-bm-${i}`, clientId: 'demo-client-001', metricId, date: add(days), value }))
}
