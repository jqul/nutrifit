// Formas de fila crudas tal y como las devuelve Supabase (snake_case).
// src/types/index.ts contiene los tipos de app (camelCase); mappers.ts convierte entre ambos.

import { CustomAnamnesisQuestion } from '../types'

export interface NutricionistaRow {
  uid: string
  email: string
  display_name: string
  approved: boolean
  role: 'trainer' | 'super_admin'
  created_at: string
  custom_anamnesis_questions: CustomAnamnesisQuestion[]
  logo_url: string | null
  accent_color: string | null
  custom_domain: string | null
  contact_phone: string | null
  consent_document_url: string | null
  app_name?: string | null
}

export interface ClienteRow {
  id: string
  nutricionista_id: string
  token: string
  auth_user_id: string | null
  name: string
  surname: string
  phone: string
  email: string | null
  birth_date: string | null
  gender: string | null
  height_cm: number | null
  goal: string | null
  allergies: string | null
  notes: string | null
  report_notes: string | null
  notes_updated_at: string | null
  consent_accepted_at: string | null
  consent_signed_name: string | null
  consent_invalidated_at?: string | null
  monthly_price: number | null
  goal_weight_kg: number | null
  custom_messages: Record<string, string> | null
  tags: string[]
  created_at: string
  last_reviewed_at: string | null
  baja_at?: string | null
  baja_reason?: string | null
  baja_note?: string | null
  /** El nutricionista oculta kcal y macros a este cliente (0061). */
  hide_numbers?: boolean
  /** 0069: lo que no le gusta comer (texto libre, separado por comas). */
  food_dislikes?: string
  /** 0080: cómo va a ser su semana en la cocina (src/lib/weekPrefs.ts). Lo escribe el cliente con set_my_week_prefs. */
  week_prefs?: unknown
}

/** Lo que devuelve get_my_client_profile(): la ficha SIN los campos internos del
 * nutricionista (notas privadas, notas del informe, precio, etiquetas...). */
export type ClientProfileRow = Omit<ClienteRow,
  'notes' | 'report_notes' | 'notes_updated_at' | 'monthly_price' | 'custom_messages' | 'tags' | 'last_reviewed_at' | 'baja_at' | 'baja_reason' | 'baja_note'>

/** Decisión del nutricionista sobre la revisión semanal de un cliente (tabla client_reviews). */
export interface ClientReviewRow {
  id: string
  client_id: string
  week_start: string
  status: 'accepted' | 'edited' | 'ignored'
  summary: { key: string; label: string; value: string; detail: string | null; tone: string }[]
  suggestion: string
  note: string
  created_at: string
  updated_at: string
}

/** Un cambio de objetivos del plan registrado por la base de datos (tabla diet_plan_changes). */
export interface DietPlanChangeRow {
  id: string
  plan_id: string
  client_id: string
  changed_at: string
  changed_by: string | null
  changes: { field: 'kcal_target' | 'protein_g' | 'carbs_g' | 'fat_g' | 'fiber_g' | 'advice'; from: number | string | null; to: number | string | null }[]
  reason: string | null
}

export interface DietPlanRow {
  id: string
  client_id: string
  nutricionista_id: string
  name: string
  kcal_target: number
  protein_g: number
  carbs_g: number
  fat_g: number
  fiber_g: number
  advice: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface DietMealRow {
  id: string
  plan_id: string
  name: string
  time: string
  kcal_target: number | null
  day_of_week: number | null // 0=lunes...6=domingo, null=todos los días
  option_group: string | null // comidas con el mismo valor son opciones intercambiables del mismo hueco
  option_label: string | null
  day_type: 'on' | 'off' | null // carb cycling: null = cualquier día
  sort_order: number
}

export interface DietMealItemRow {
  id: string
  meal_id: string
  food_name: string
  quantity: string
  unit: string
  kcal: number | null
  protein_g: number | null
  carbs_g: number | null
  fat_g: number | null
  fiber_g: number | null
  sugar_g: number | null
  sodium_mg: number | null
  saturated_fat_g: number | null
  calcium_mg: number | null
  iron_mg: number | null
  zinc_mg: number | null
  recipe_id: string | null
  sort_order: number
}

export interface DietSupplementRow {
  id: string
  plan_id: string
  name: string
  dose: string
  timing: string
  visible_to_client: boolean
}

/** Qué se mide (0066): % de grasa, cintura… o una métrica propia. */
export interface MetricDefinitionRow {
  id: string
  nutricionista_id: string
  key: string | null
  name: string
  unit: string
  client_visible: boolean
  sort_order: number
  created_at: string
}

export interface BodyMetricRow {
  id: string
  client_id: string
  metric_id: string
  date: string
  value: number | string
  created_at: string
}

/** Fases del plan de un cliente (0065). Las fechas son YYYY-MM-DD, ambas incluidas. */
export interface PlanPhaseRow {
  id: string
  client_id: string
  nutricionista_id: string
  name: string
  description: string
  start_date: string
  end_date: string
  template_id: string | null
  auto_apply?: boolean
  applied_at?: string | null
  apply_error?: string | null
  created_at: string
}

export interface DietTemplateRow {
  id: string
  nutricionista_id: string
  name: string
  plan: unknown // jsonb snapshot
}

export interface WeightLogRow {
  id: string
  client_id: string
  date: string
  weight_kg: number
  note: string | null
}

export interface CycleLogRow {
  id: string
  client_id: string
  start_date: string
}

export interface GuideRow {
  id: string
  nutricionista_id: string
  title: string
  emoji: string
  body: string
  sort_order: number
  created_at: string
  /** 0064: vacío = lo ven todos los clientes; con etiquetas = solo los que tengan alguna. */
  visible_tags?: string[]
}

export interface EatingOutGuideRow {
  id: string
  nutricionista_id: string
  emoji: string
  label: string
  tips: unknown // jsonb string[]
  sort_order: number
  created_at: string
}

export interface ProgressPhotoRow {
  id: string
  client_id: string
  date: string
  front_url: string | null
  side_url: string | null
  back_url: string | null
  note: string | null
}

export interface FoodRow {
  id: string
  name: string
  category: string
  kcal: number
  protein_g: number
  carbs_g: number
  fat_g: number
  fiber_g: number | null
  sugar_g: number | null
  sodium_mg: number | null
  saturated_fat_g: number | null
  calcium_mg: number | null
  iron_mg: number | null
  zinc_mg: number | null
  reference: string | null
  nutricionista_id: string | null // null = alimento del sistema, visible para todos
}

export interface MessageTemplateRow {
  id: string
  nutricionista_id: string
  tipo: 'nuevo_plan' | 'racha' | 'checkin_recordatorio' | 'custom'
  nombre: string
  texto: string
  created_at: string
}

export interface DailyCheckinRow {
  id: string
  client_id: string
  date: string
  followed_plan: 'si' | 'parcial' | 'no'
  hunger: number
  energy: number
  mood: number
  water_l: number | null
  notes: string | null
  steps: number | null
  bristol_scale: number | null
  bloating: number | null
  abdominal_pain: number | null
}

export interface AppointmentRow {
  id: string
  nutricionista_id: string
  client_id: string | null
  title: string
  start_at: string
  end_at: string
  status: 'pendiente' | 'confirmada' | 'cancelada' | 'completada'
  notes: string
  recurring: 'weekly' | null
  google_event_id: string | null
  video_link: string | null
}

export interface RecipeRow {
  id: string
  nutricionista_id: string | null // null = receta del sistema, visible para todos
  name: string
  items: unknown // jsonb: EditableItem[] tal cual (camelCase), snapshot igual que diet_templates.plan
  photo_url: string | null
  steps: string | null // pasos de preparación, texto libre (un paso por línea)
  created_at: string
  // 0062: opcionales porque las filas antiguas y los datos de demo no los traen
  meal_type?: 'desayuno' | 'comida' | 'merienda' | 'cena' | 'snack' | null
  tags?: string[]
  /** El cliente la ve en su libro de recetas aunque no esté en su plan. */
  in_recipe_book?: boolean
  /** 0064: si no está vacío, solo los clientes con alguna de estas etiquetas la ven en su libro. */
  book_tags?: string[]
  diet_types?: string[]
  prep_minutes?: number | null
  video_url?: string | null
  /** 0067: alérgenos que lleva (ids de allergens.ts) y para cuántas raciones es. */
  allergens?: string[]
  servings?: number | null
}

export interface MealLogRow {
  id: string
  client_id: string
  date: string
  meal_name: string
  photo_url: string | null
  note: string | null
  created_at: string
  option_label?: string | null
  planned_kcal?: number | null
  planned_protein_g?: number | null
  planned_carbs_g?: number | null
  planned_fat_g?: number | null
}

export interface AnamnesisRow {
  id: string
  client_id: string
  answers: Record<string, string>
  completed_at: string | null
  updated_at: string
}

export interface CustomSurveyRow {
  id: string
  nutricionista_id: string
  name: string
  frequency: 'weekly' | 'monthly'
  questions: CustomAnamnesisQuestion[]
  active: boolean
  created_at: string
}

export interface SurveyResponseRow {
  id: string
  survey_id: string
  client_id: string
  period_key: string
  answers: Record<string, string>
  submitted_at: string
}

export interface BloodMarkerRow {
  id: string
  client_id: string
  date: string
  marker_key: string
  value: number
  created_at: string
}

export interface LabReportRow {
  id: string
  client_id: string
  date: string
  file_path: string
  file_name: string
  uploaded_at: string
}

export interface ClinicalNoteRow {
  id: string
  client_id: string
  date: string
  note: string
  created_at: string
}

export interface InvoiceRow {
  id: string
  nutricionista_id: string
  client_id: string
  period: string
  amount: number
  status: 'pendiente' | 'pagado'
  created_at: string
}
