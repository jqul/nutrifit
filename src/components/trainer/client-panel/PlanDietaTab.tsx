import { useState, useEffect, useCallback, useMemo } from 'react'
import { ClientData, DietPlan, Food } from '../../../types'
import { supabase } from '../../../lib/supabase'
import { DietMealRow, DietMealItemRow, DietSupplementRow, DietTemplateRow, RecipeRow } from '../../../lib/supabase-types'
import { foodFromRow } from '../../../lib/mappers'
import { detectAllergenConflict } from '../../../lib/allergens'
import { AllergyNotice } from '../../shared/AllergyNotice'
import { WeekPrefsSummary } from './plan-dieta/WeekPrefsSummary'
import { dislikeMatch } from '../../../lib/foodDislikes'
import { detectDrugInteraction } from '../../../lib/drugNutrientInteractions'
import { DietaryTag, foodMatchesTags } from '../../../lib/dietaryTags'
import { sendPush } from '../../../lib/usePushNotifications'
import { DEMO_DIET_TEMPLATES, DEMO_RECIPES, DEMO_ANAMNESIS } from '../../../lib/demo-data'
import { printDietPlan } from '../../../lib/printPlan'
import { printRecipeBook } from '../../../lib/printRecipeBook'
import { ScannedFood } from '../../../lib/openFoodFacts'
import { computeMacros, convertQuantity, MacroKey } from '../../../lib/foodConversion'
import { SubstituteItem, suggestSubstitutes, substituteGrams } from '../../../lib/exchangeGroups'
import { FitResult, fitPlanToTargets } from '../../../lib/planFit'
import { FitPlanModal } from './plan-dieta/FitPlanModal'
import { MenuProposalModal } from './plan-dieta/MenuProposalModal'
import { PlanPhasesCard } from './plan-dieta/PlanPhasesCard'
import { ProposedMeal } from '../../../lib/menuProposal'
import { buildWAUrl } from '../../../lib/whatsapp'
import { Button } from '../../shared/Button'
import { BarcodeScanner } from '../../shared/BarcodeScanner'
import { RecipeEditorPanel } from '../../shared/RecipeEditorPanel'
import { toast } from '../../shared/Toast'
import { FoodConverterDrawer } from '../FoodConverterDrawer'
import { ImportDietPlanModal } from './ImportDietPlanModal'
import { FoodForm } from '../FoodForm'
import { Modal } from '../../shared/Modal'
import { FoodDraft, blankFoodDraft, draftToColumns, normalizeFoodName } from '../../../lib/foodDraft'
import { createOwnFood } from '../../../lib/ownFoods'
import {
  EditableItem, EditableMeal, EditableSupplement, buildSavePlanPayload, DAY_LABELS, MACRO_LABELS, newId, sumItemMacros, sumMealsMacros, scaleRecipeToKcal, applyFitToMeals, demoPlanToEditable, usesAdvancedOptions,
} from './plan-dieta/planModel'
import { NumInput, MacroProgressBar, MicroInput } from './plan-dieta/PlanInputs'
import { ActionMenu } from './plan-dieta/ActionMenu'
import { MealSummary } from './plan-dieta/MealSummary'
import { RecipeGroup } from './plan-dieta/RecipeGroup'
import { GOAL_LABELS } from '../../../lib/constants'
import { rankTemplates, readTemplateMeta, templateFitReasons } from '../../../lib/templateMeta'
import { filterByCategories, usedCategories, weekFitIssues } from '../../../lib/recipeCategories'
import { isEmptyWeekPrefs } from '../../../lib/weekPrefs'
import { MetabolicCalculatorPanel } from './plan-dieta/MetabolicCalculatorPanel'
import { ShoppingListPreview } from './plan-dieta/ShoppingListPreview'
import { FoodTagFilterPills, FoodTagBadges } from './plan-dieta/FoodTagWidgets'
import { PlanHistory } from './PlanHistory'
import { PlanVersions } from './PlanVersions'
import { gramsToPercent, percentToGrams, percentTotal } from '../../../lib/macroUnits'
import { diffPlanTargets, formatPlanChange, targetsFromForm, PlanTargets } from '../../../lib/planChanges'
import { decideApply, decideSave, evaluateTargets, targetsChanged, targetsFingerprint } from '../../../lib/planGuard'
import { ageFromBirthDate, sexFromGender } from '../../../lib/metabolicCalculator'
import { reproductiveStatusFromAnswer } from '../../../lib/planSafety'
import { useReproductiveCheck } from '../../../hooks/useReproductiveCheck'
import { PlanSignalList } from '../../shared/PlanSignalList'
import { ProfessionalConfirmation } from '../../shared/ProfessionalConfirmation'
import { ProfessionalEvaluation } from '../../shared/ProfessionalEvaluation'
import {
  ThumbsDown, Plus, Trash2, Eye, EyeOff, BookmarkPlus, AlertTriangle, ChefHat, Download, Barcode, FlaskConical,
  ChevronDown, ChevronUp, Copy, Repeat, BookOpen, Calculator, X, Send, Layers, FileSpreadsheet, Pill, Pencil, Check,
} from 'lucide-react'

export function PlanDietaTab({ client, nutricionistaId, nutricionistaName, nutricionistaLogoUrl, nutricionistaAccentColor, demoPlan, personalMode, onUpdateClient }: {
  client: ClientData; nutricionistaId: string; nutricionistaName?: string
  /** Para el interruptor «Ocultar calorías y macros»; sin él no se muestra (modo personal). */
  onUpdateClient?: (updates: Partial<ClientData>) => Promise<boolean>
  nutricionistaLogoUrl?: string | null; nutricionistaAccentColor?: string | null
  demoPlan?: DietPlan
  // true en modo personal (ver PersonalModeShell) — el "cliente" es quien
  // está usando la pantalla, así que los textos en tercera persona
  // ("este cliente", "para el cliente") se cambian a segunda persona.
  personalMode?: boolean
}) {
  const demoEditable = demoPlan ? demoPlanToEditable(demoPlan) : null
  const [loading, setLoading] = useState(!demoPlan)
  const [saving, setSaving] = useState(false)
  const [planId, setPlanId] = useState<string | null>(demoPlan ? demoPlan.id : null)
  const [kcalTarget, setKcalTarget] = useState(demoEditable?.kcalTarget ?? '')
  // Cómo se escriben los macros en pantalla: en gramos (como se guardan) o como % de las kcal.
  const [macroUnit, setMacroUnit] = useState<'g' | '%'>('g')
  const [proteinG, setProteinG] = useState(demoEditable?.proteinG ?? '')
  const [carbsG, setCarbsG] = useState(demoEditable?.carbsG ?? '')
  const [fatG, setFatG] = useState(demoEditable?.fatG ?? '')
  const [fiberG, setFiberG] = useState(demoEditable?.fiberG ?? '')
  const [advice, setAdvice] = useState(demoEditable?.advice ?? '')
  // Objetivos tal y como están guardados: se comparan con los del formulario para avisar
  // de que un cambio va a quedar en el historial y pedir el motivo (opcional).
  const [savedTargets, setSavedTargets] = useState<PlanTargets | null>(demoEditable ? targetsFromForm({
    kcal: demoEditable.kcalTarget, protein: demoEditable.proteinG, carbs: demoEditable.carbsG, fat: demoEditable.fatG, fiber: demoEditable.fiberG, advice: demoEditable.advice,
  }) : null)
  const [changeReason, setChangeReason] = useState('')
  const [savedTick, setSavedTick] = useState(0)
  const [meals, setMeals] = useState<EditableMeal[]>(demoEditable?.meals ?? [])
  const [supplements, setSupplements] = useState<EditableSupplement[]>(demoEditable?.supplements ?? [])
  const [templates, setTemplates] = useState<DietTemplateRow[]>([])
  const [showCalculator, setShowCalculator] = useState(false)
  // Objetivos en modo lectura salvo que se pida editarlos (o el plan aún no tenga objetivo).
  const [editingTargets, setEditingTargets] = useState(false)
  const [recipesOpen, setRecipesOpen] = useState(false)
  const [recipeCategories, setRecipeCategories] = useState<string[]>([])
  const [onlyFitting, setOnlyFitting] = useState(false)
  const hasWeekPrefs = !!client.weekPrefs && !isEmptyWeekPrefs(client.weekPrefs)
  const [templateFormOpen, setTemplateFormOpen] = useState(false)
  // Comidas abiertas para editar. Las que tienen alimentos se ven en modo lectura
  // (MealSummary); una comida vacía —recién creada— se abre sola.
  const [editingMeals, setEditingMeals] = useState<Set<string>>(new Set())
  const [templateName, setTemplateName] = useState('')
  const [foods, setFoods] = useState<Food[]>([])
  const [openSuggestFor, setOpenSuggestFor] = useState<string | null>(null)
  // Pills de filtro dietoterapéutico (sin gluten, bajo FODMAP...) — un único
  // filtro compartido por el buscador de "añadir alimento" y el de
  // "sustituir", así el nutricionista no tiene que repetir la selección.
  const [activeFoodTags, setActiveFoodTags] = useState<DietaryTag[]>([])
  const toggleFoodTag = (tag: DietaryTag) =>
    setActiveFoodTags(prev => prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag])
  const [recipes, setRecipes] = useState<RecipeRow[]>([])
  const [savingRecipeFor, setSavingRecipeFor] = useState<string | null>(null)
  const [recipeNameDraft, setRecipeNameDraft] = useState('')
  const [editingRecipe, setEditingRecipe] = useState<RecipeRow | null>(null)

  useEffect(() => {
    supabase.from('foods').select('*').order('name').then(({ data }) => setFoods((data || []).map(foodFromRow)))
  }, [])

  // Alertas de seguridad fármaco-nutriente (Sintrom+verduras de hoja verde,
  // Eutirox+café/lácteos/calcio, estatinas+pomelo...): se cruzan contra la
  // medicación de la anamnesis, igual que las alergias se cruzan contra
  // client.allergies — ver detectDrugInteraction.
  const [medicacion, setMedicacion] = useState('')
  useEffect(() => {
    if (demoPlan) { setMedicacion(DEMO_ANAMNESIS[client.id]?.medicacion || ''); return }
    supabase.from('anamnesis').select('answers').eq('client_id', client.id).maybeSingle()
      .then(({ data }) => setMedicacion((data?.answers as Record<string, string> | null)?.medicacion || ''))
  }, [client.id, demoPlan])

  // Embarazo/lactancia (pregunta cerrada del cuestionario) con TRES estados: cargando, leído y error. Un error NO es «no hay embarazo».
  const { check: reproductiveCheck, answer: embarazoLactancia } = useReproductiveCheck(client.id, !!demoPlan)
  // Último peso conocido: para el IMC y la TMB del motor de evaluación (sin él esas señales simplemente no se calculan).
  const [lastWeightKg, setLastWeightKg] = useState<number | null>(null)
  useEffect(() => {
    if (demoPlan) return
    let cancelled = false
    Promise.resolve(supabase.from('weight_logs').select('weight_kg').eq('client_id', client.id).order('date', { ascending: false }).limit(1))
      .then(({ data }) => { if (!cancelled) setLastWeightKg(data?.[0]?.weight_kg != null ? Number(data[0].weight_kg) : null) }).catch(() => {})
    return () => { cancelled = true }
  }, [client.id, demoPlan])
  // Evaluación de los objetivos que hay AHORA en el formulario (a mano, de una plantilla o de la calculadora), con los datos del cliente.
  // La confirmación del profesional vale solo para ese objetivo exacto y esas señales (huella): si cambia algo, deja de valer.
  const guardProfile = useMemo(() => ({
    sex: sexFromGender(client.gender), ageYears: ageFromBirthDate(client.birthDate), birthDate: client.birthDate, heightCm: client.heightCm,
    reproductiveStatus: reproductiveStatusFromAnswer(embarazoLactancia), reproductiveCheck,
  }), [client.gender, client.birthDate, client.heightCm, embarazoLactancia, reproductiveCheck])
  const currentTargets = { kcal: kcalTarget, proteinG, carbsG, fatG }
  const targetsEval = evaluateTargets(guardProfile, client.goal, lastWeightKg, currentTargets)
  const targetsPrint = targetsFingerprint(currentTargets, targetsEval)
  const [confirmedPrint, setConfirmedPrint] = useState<string | null>(null)
  // Evaluación profesional ESPECÍFICA (embarazo/lactancia con objetivo sin determinar): declaración + justificación, ligada al objetivo exacto.
  const [evaluatedPrint, setEvaluatedPrint] = useState<string | null>(null)
  const [evaluationReason, setEvaluationReason] = useState('')
  const targetsAreNew = targetsChanged(savedTargets ? { kcal: savedTargets.kcal_target, proteinG: savedTargets.protein_g, carbsG: savedTargets.carbs_g, fatG: savedTargets.fat_g } : null, currentTargets)

  const loadRecipes = useCallback(async () => {
    if (demoPlan) { setRecipes(DEMO_RECIPES); return }
    // Propias + recetas del sistema (nutricionista_id null) — el punto de
    // partida además de las tuyas, no en sustitución.
    const { data } = await supabase.from('recipes').select('*')
      .or(`nutricionista_id.eq.${nutricionistaId},nutricionista_id.is.null`).order('name')
    setRecipes(data || [])
  }, [nutricionistaId, demoPlan])

  useEffect(() => { loadRecipes() }, [loadRecipes])

  const saveMealAsRecipe = async (mealId: string, name: string) => {
    if (!name.trim()) { toast('Ponle un nombre a la receta', 'warn'); return }
    const meal = meals.find(m => m.id === mealId)
    if (!meal || meal.items.length === 0) { toast('Añade algún alimento antes de guardar la receta', 'warn'); return }
    if (demoPlan) { toast('Modo demo: los cambios no se guardan', 'ok'); setSavingRecipeFor(null); setRecipeNameDraft(''); return }
    const { error } = await supabase.from('recipes').insert({
      nutricionista_id: nutricionistaId, name: name.trim(), items: meal.items,
    })
    if (error) { toast('Error: ' + error.message, 'warn'); return }
    toast(`Receta "${name.trim()}" guardada ✓`, 'ok')
    setSavingRecipeFor(null); setRecipeNameDraft('')
    await loadRecipes()
  }

  const insertRecipe = (mealId: string, recipe: RecipeRow) => {
    const rawItems = (recipe.items as EditableItem[] | null) || []
    const meal = meals.find(m => m.id === mealId)
    if (!meal) return
    // Constructor de menú por tramo calórico: si la comida ya tiene un
    // objetivo de kcal, la receta se escala sola al hueco que queda (target
    // menos lo que ya hay puesto), en vez de insertarse a su tamaño original.
    const mealTarget = parseFloat(meal.kcalTarget)
    const alreadyUsed = sumItemMacros(meal.items).kcal
    const remaining = mealTarget - alreadyUsed
    const shouldScale = !isNaN(mealTarget) && mealTarget > 0 && remaining > 0
    const scaled = shouldScale ? scaleRecipeToKcal(rawItems, remaining) : rawItems.map(i => ({ ...i, id: newId() }))
    // Se etiqueta cada ítem con la receta de origen (no la trae el jsonb de
    // la receta en sí) para poder filtrar el recetario dinámico a solo las
    // recetas realmente usadas en este plan.
    const items = scaled.map(i => ({ ...i, recipeId: recipe.id }))
    updateMeal(mealId, { items: [...meal.items, ...items] })
    toast(shouldScale
      ? `Receta "${recipe.name}" insertada y ajustada a ${Math.round(remaining)} kcal ✓`
      : `Receta "${recipe.name}" insertada ✓`, 'ok')
  }

  const deleteRecipe = async (id: string) => {
    if (demoPlan) { toast('Modo demo: los cambios no se guardan', 'ok'); return }
    setRecipes(prev => prev.filter(r => r.id !== id))
    await supabase.from('recipes').delete().eq('id', id)
  }

  const copyRecipe = async (recipe: RecipeRow) => {
    if (demoPlan) { toast('Modo demo: los cambios no se guardan', 'ok'); return }
    const { error } = await supabase.from('recipes').insert({
      nutricionista_id: nutricionistaId, name: `${recipe.name} (copia)`, items: recipe.items,
    })
    if (error) { toast('Error: ' + error.message, 'warn'); return }
    toast(`"${recipe.name}" copiada a tus recetas ✓`, 'ok')
    await loadRecipes()
  }

  const setRecipePhoto = async (recipe: RecipeRow, url: string) => {
    if (demoPlan) { toast('Modo demo: los cambios no se guardan', 'ok'); return }
    setRecipes(prev => prev.map(r => r.id === recipe.id ? { ...r, photo_url: url || null } : r))
    await supabase.from('recipes').update({ photo_url: url || null }).eq('id', recipe.id)
  }

  const loadTemplates = useCallback(async () => {
    if (demoPlan) { setTemplates(DEMO_DIET_TEMPLATES); return }
    const { data } = await supabase.from('diet_templates').select('*').eq('nutricionista_id', nutricionistaId)
    setTemplates(data || [])
  }, [nutricionistaId, demoPlan])

  const loadPlan = useCallback(async () => {
    if (demoPlan) return
    setLoading(true)
    const { data: planRow } = await supabase.from('diet_plans').select('*').eq('client_id', client.id).eq('is_active', true).maybeSingle()
    if (!planRow) {
      setPlanId(null); setMeals([]); setSupplements([])
      setKcalTarget(''); setProteinG(''); setCarbsG(''); setFatG(''); setFiberG(''); setAdvice('')
      setSavedTargets(null)
      setLoading(false)
      return
    }
    const [{ data: mealRows }, { data: supRows }] = await Promise.all([
      supabase.from('diet_meals').select('*').eq('plan_id', planRow.id).order('sort_order'),
      supabase.from('diet_supplements').select('*').eq('plan_id', planRow.id),
    ])
    let itemRows: DietMealItemRow[] = []
    if (mealRows?.length) {
      const { data } = await supabase.from('diet_meal_items').select('*').in('meal_id', mealRows.map((m: DietMealRow) => m.id)).order('sort_order')
      itemRows = data || []
    }
    setPlanId(planRow.id)
    setKcalTarget(String(planRow.kcal_target ?? ''))
    setProteinG(String(planRow.protein_g ?? ''))
    setCarbsG(String(planRow.carbs_g ?? ''))
    setFatG(String(planRow.fat_g ?? ''))
    setFiberG(String(planRow.fiber_g ?? ''))
    setAdvice(planRow.advice || '')
    setSavedTargets({
      kcal_target: Number(planRow.kcal_target) || 0, protein_g: Number(planRow.protein_g) || 0, carbs_g: Number(planRow.carbs_g) || 0,
      fat_g: Number(planRow.fat_g) || 0, fiber_g: Number(planRow.fiber_g) || 0, advice: planRow.advice || '',
    })
    setMeals((mealRows || []).map((m: DietMealRow) => ({
      id: m.id, name: m.name, time: m.time, kcalTarget: m.kcal_target != null ? String(m.kcal_target) : '',
      dayOfWeek: m.day_of_week, optionGroup: m.option_group, optionLabel: m.option_label, dayType: m.day_type,
      items: itemRows.filter(i => i.meal_id === m.id).map(i => ({
        id: i.id, foodName: i.food_name, quantity: i.quantity, unit: i.unit,
        kcal: i.kcal != null ? String(i.kcal) : '', proteinG: i.protein_g != null ? String(i.protein_g) : '',
        carbsG: i.carbs_g != null ? String(i.carbs_g) : '', fatG: i.fat_g != null ? String(i.fat_g) : '',
        fiberG: i.fiber_g != null ? String(i.fiber_g) : '', sugarG: i.sugar_g != null ? String(i.sugar_g) : '',
        sodiumMg: i.sodium_mg != null ? String(i.sodium_mg) : '', saturatedFatG: i.saturated_fat_g != null ? String(i.saturated_fat_g) : '',
        calciumMg: i.calcium_mg != null ? String(i.calcium_mg) : '', ironMg: i.iron_mg != null ? String(i.iron_mg) : '',
        zincMg: i.zinc_mg != null ? String(i.zinc_mg) : '', recipeId: i.recipe_id,
      })),
    })))
    setSupplements((supRows || []).map((s: DietSupplementRow) => ({
      id: s.id, name: s.name, dose: s.dose, timing: s.timing, visibleToClient: s.visible_to_client,
    })))
    setLoading(false)
  }, [client.id, demoPlan])

  useEffect(() => { loadPlan(); loadTemplates() }, [loadPlan, loadTemplates])

  const handleCreatePlan = async () => {
    const { error } = await supabase.from('diet_plans').insert({
      client_id: client.id, nutricionista_id: nutricionistaId, name: 'Plan de dieta',
      kcal_target: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0, advice: '', is_active: true,
      created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    })
    if (error) { toast('Error: ' + error.message, 'warn'); return }
    await loadPlan()
  }

  const handleSave = async () => {
    if (!planId) return
    // Guarda de los objetivos: se vuelve a evaluar JUSTO ahora y se compara con lo que el profesional confirmó. Si el objetivo que se va
    // a guardar no es el que se evaluó y confirmó, no se guarda sin una nueva evaluación. (También en la demo, para que se vea igual.)
    const decision = decideSave({ evaluation: targetsEval, fingerprint: targetsPrint, confirmedFingerprint: confirmedPrint, changed: targetsAreNew, attestation: evaluatedPrint ? { fingerprint: evaluatedPrint, reason: evaluationReason } : null })
    if (!decision.allowed) { toast(decision.message!, 'warn'); return }
    if (demoPlan) { toast('Modo demo: los cambios no se guardan', 'ok'); return }
    setSaving(true)
    // Todo el guardado en una sola operación del servidor: o queda el plan entero guardado, o no cambia nada
    // (antes eran decenas de peticiones sueltas y, si una fallaba, el plan se quedaba a medias).
    const { error } = await supabase.rpc('save_diet_plan', {
      p_plan_id: planId,
      p_plan: buildSavePlanPayload({ kcalTarget, proteinG, carbsG, fatG, fiberG, advice, changeReason, meals, supplements }),
    })
    if (error) {
      setSaving(false)
      toast('No se pudo guardar el plan, no se ha cambiado nada: ' + error.message, 'warn')
      return
    }
    setSaving(false)
    setChangeReason('')
    setConfirmedPrint(null)
    setEvaluatedPrint(null)
    setEvaluationReason('')
    setSavedTick(t => t + 1)
    toast('Plan de dieta guardado ✓', 'ok')
    sendPush({ clientId: client.id }, 'Tu plan de dieta se ha actualizado 🥗', 'Tu nutricionista ha actualizado tu plan — échale un vistazo.')
    await loadPlan()
  }

  // Cambios de objetivos que se van a registrar en el historial al guardar.
  const pendingChanges = planId
    ? diffPlanTargets(savedTargets, targetsFromForm({ kcal: kcalTarget, protein: proteinG, carbs: carbsG, fat: fatG, fiber: fiberG, advice }))
    : []

  const handlePrint = () => {
    const printable: DietPlan = {
      id: planId || '', clientId: client.id, nutricionistaId, name: 'Plan de dieta',
      kcalTarget: parseFloat(kcalTarget) || 0, proteinG: parseFloat(proteinG) || 0,
      carbsG: parseFloat(carbsG) || 0, fatG: parseFloat(fatG) || 0, fiberG: parseFloat(fiberG) || 0, advice, isActive: true,
      meals: meals.map(m => ({
        id: m.id, name: m.name, time: m.time, kcalTarget: m.kcalTarget ? parseFloat(m.kcalTarget) : null,
        dayOfWeek: m.dayOfWeek as DietPlan['meals'][number]['dayOfWeek'],
        optionGroup: m.optionGroup, optionLabel: m.optionLabel, dayType: m.dayType,
        items: m.items.map(i => ({ id: i.id, foodName: i.foodName, quantity: i.quantity, unit: i.unit, kcal: null, proteinG: null, carbsG: null, fatG: null })),
      })),
      supplements: supplements.map(s => ({ id: s.id, name: s.name, dose: s.dose, timing: s.timing, visibleToClient: s.visibleToClient })),
      createdAt: Date.now(), updatedAt: Date.now(),
    }
    printDietPlan(client, printable, { logoUrl: nutricionistaLogoUrl, accentColor: nutricionistaAccentColor })
  }

  // Payload compartido por "Guardar como plantilla" y "Duplicar plan" — el
  // mismo snapshot de la estructura actual (comidas, alimentos,
  // suplementos, macros), solo cambia el nombre con el que se guarda.
  const buildTemplatePayload = () => ({
    kcalTarget: parseFloat(kcalTarget) || 0, proteinG: parseFloat(proteinG) || 0,
    carbsG: parseFloat(carbsG) || 0, fatG: parseFloat(fatG) || 0, fiberG: parseFloat(fiberG) || 0, advice,
    meals: meals.map(m => ({
      name: m.name, time: m.time, kcalTarget: m.kcalTarget, dayOfWeek: m.dayOfWeek,
      optionGroup: m.optionGroup, optionLabel: m.optionLabel, dayType: m.dayType, items: m.items,
    })),
    supplements: supplements.map(s => ({ name: s.name, dose: s.dose, timing: s.timing, visibleToClient: s.visibleToClient })),
  })

  const saveTemplateAs = async (name: string) => {
    if (demoPlan) { toast('Modo demo: los cambios no se guardan', 'ok'); return true }
    const { error } = await supabase.from('diet_templates').insert({
      nutricionista_id: nutricionistaId, name, plan: buildTemplatePayload(),
    })
    if (error) { toast('Error: ' + error.message, 'warn'); return false }
    await loadTemplates()
    return true
  }

  const handleSaveTemplate = async (): Promise<boolean> => {
    if (!templateName.trim()) { toast('Ponle un nombre a la plantilla', 'warn'); return false }
    const ok = await saveTemplateAs(templateName.trim())
    if (!ok) return false
    toast('Plantilla guardada ✓', 'ok')
    setTemplateName('')
    return true
  }

  // "Duplicar plan": guarda la estructura actual como plantilla con un
  // nombre automático (fecha de hoy), lista para aplicarla de inmediato
  // sobre este mismo plan y ajustar solo lo que cambie en la nueva fase
  // (ej. Definición 1800kcal → Ajuste 1650kcal) sin volver a montarla
  // comida a comida. No crea un plan activo nuevo aparte — esta app solo
  // tiene un plan activo por cliente a la vez — pero evita el tecleo
  // repetitivo, que es el verdadero coste de "empezar de cero".
  const handleDuplicatePlan = async () => {
    if (meals.length === 0) { toast('No hay nada que duplicar todavía', 'warn'); return }
    const stamp = new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })
    const ok = await saveTemplateAs(`Copia de ${client.name} — ${stamp}`)
    if (!ok) return
    toast('Plan duplicado ✓ — aplícalo desde "Planificación" para ajustar la nueva fase', 'ok')
  }

  const templateClient = { goal: client.goal, kcal: parseFloat(kcalTarget) || null, weekPrefs: client.weekPrefs }
  const applyTemplate = (tpl: DietTemplateRow) => {
    const p = tpl.plan as any
    // Una plantilla que fue válida antes (o para otro cliente) no se da por buena: se evalúa con los datos de HOY de este cliente.
    const check = decideApply(evaluateTargets(guardProfile, client.goal, lastWeightKg, { kcal: p.kcalTarget, proteinG: p.proteinG, carbsG: p.carbsG, fatG: p.fatG }), 'plantilla')
    if (!check.allowed) { toast(check.message!, 'warn'); return }
    setKcalTarget(String(p.kcalTarget ?? '')); setProteinG(String(p.proteinG ?? ''))
    setCarbsG(String(p.carbsG ?? '')); setFatG(String(p.fatG ?? '')); setFiberG(String(p.fiberG ?? ''))
    setAdvice(p.advice || '')
    setMeals((p.meals || []).map((m: any) => ({
      id: newId(), name: m.name, time: m.time, kcalTarget: m.kcalTarget || '', dayOfWeek: m.dayOfWeek ?? null,
      optionGroup: m.optionGroup ?? null, optionLabel: m.optionLabel ?? null, dayType: m.dayType ?? null,
      items: (m.items || []).map((i: any) => ({ ...i, id: newId() })),
    })))
    setSupplements((p.supplements || []).map((s: any) => ({ ...s, id: newId() })))
    toast(`Plantilla "${tpl.name}" aplicada — recuerda guardar`, 'ok')
  }

  // ── Cuadrante semanal ─────────────────────────────────────────
  // 'all' = pestaña "Todos los días" (comidas con dayOfWeek null).
  const [selectedDay, setSelectedDay] = useState<number | 'all'>('all')
  const [copyFromDay, setCopyFromDay] = useState('')

  // ── Carb cycling (día ON/OFF) ──────────────────────────────────
  // 'all' = ver las comidas de ambos tipos de día a la vez (para editarlas);
  // solo importa para calcular la suma de macros del día, que si no doblaría
  // ON+OFF como si se comieran las dos el mismo día.
  const [selectedDayType, setSelectedDayType] = useState<'all' | 'on' | 'off'>('all')
  const usesCarbCycling = meals.some(m => m.dayType != null)
  // Propuesta de "Ajustar comidas al objetivo" (null = ventana cerrada). No guarda nada: solo cambia el borrador.
  const [fitPreview, setFitPreview] = useState<FitResult | null>(null)

  const visibleMeals = meals.filter(m => selectedDay === 'all' ? m.dayOfWeek == null : (m.dayOfWeek === selectedDay || m.dayOfWeek == null))
  const usesWeeklyMenu = meals.some(m => m.dayOfWeek != null)
  // Dos niveles: lo básico (objetivos, comidas, alimentos) siempre a la vista; lo avanzado (menú por días, opciones
  // intercambiables, ON/OFF y suplementos) plegado hasta que se necesita. Si el plan ya lo usa, se muestra sin más.
  const [advancedWanted, setAdvancedWanted] = useState(false)
  const planUsesAdvanced = usesAdvancedOptions(meals, supplements)
  const advanced = advancedWanted || planUsesAdvanced
  const hideAdvanced = () => { setAdvancedWanted(false); setSelectedDay('all'); setSelectedDayType('all') }
  // En "Cualquiera" no tiene sentido sumar la variante ON y la OFF de la
  // misma comida a la vez (se contaría dos veces un mismo hueco) — así que
  // ahí solo cuentan las comidas sin dayType (las que aplican cualquier
  // día); hay que elegir ON u OFF para ver el total de ese tipo de día.
  const macroMeals = selectedDayType === 'all' ? visibleMeals.filter(m => m.dayType == null) : visibleMeals.filter(m => m.dayType === selectedDayType || m.dayType == null)
  // Agrupa visibleMeals por optionGroup para la pauta flexible por opciones
  // — cada grupo es un array de 1+ comidas; las comidas con optionGroup null
  // forman su propio grupo de 1 (comportamiento normal, sin cambios visuales).
  // Mantiene el orden de aparición de visibleMeals.
  const mealGroups: EditableMeal[][] = []
  {
    const groupsByOptionId = new Map<string, EditableMeal[]>()
    for (const m of visibleMeals) {
      if (m.optionGroup) {
        let group = groupsByOptionId.get(m.optionGroup)
        if (!group) { group = []; groupsByOptionId.set(m.optionGroup, group); mealGroups.push(group) }
        group.push(m)
      } else {
        mealGroups.push([m])
      }
    }
  }

  // ── Ajustar comidas al objetivo ──
  // Se ajusta lo que se está viendo (el día y el tipo de día elegidos), con una comida por hueco: es la misma
  // suma que muestran las barras de progreso.
  const fitTargets = { kcal: parseFloat(kcalTarget) || 0, proteinG: parseFloat(proteinG) || 0, carbsG: parseFloat(carbsG) || 0, fatG: parseFloat(fatG) || 0 }
  const fitSlots = Array.from(new Map(macroMeals.map(m => [m.optionGroup || m.id, m])).values())
  const openFitPreview = () => {
    const slotIdByGroup = new Map(fitSlots.map(m => [m.optionGroup || m.id, m.id]))
    const alternatives = macroMeals.filter(m => !fitSlots.includes(m)).map(m => ({ meal: m, slotId: slotIdByGroup.get(m.optionGroup || m.id) as string }))
    setFitPreview(fitPlanToTargets({ slots: fitSlots, alternatives, targets: fitTargets }))
  }
  const applyFit = () => {
    if (!fitPreview) return
    setMeals(prev => applyFitToMeals(prev, fitPreview))
    setFitPreview(null)
    toast('Ajuste aplicado al borrador — revisa y pulsa «Guardar plan» ✓', 'ok')
  }
  const fitScopeLabel = (selectedDay === 'all' ? 'las comidas de todos los días' : DAY_LABELS[selectedDay as number])
    + (usesCarbCycling && selectedDayType !== 'all' ? ` · día ${selectedDayType === 'on' ? 'ON' : 'OFF'}` : '')
  // Las comidas de "todos los días" son las mismas en cada día: ajustarlas desde un día concreto las cambia en todos.
  const fitSharedNote = fitPreview && selectedDay !== 'all' && fitPreview.changes.some(c => meals.find(m => m.id === c.mealId)?.dayOfWeek == null)
    ? 'Algunas de estas comidas son de «todos los días»: al ajustarlas cambian también en los demás días.' : null

  const copyDayMeals = () => {
    if (copyFromDay === '' || selectedDay === 'all') return
    const sourceDay = parseInt(copyFromDay, 10)
    const sourceMeals = meals.filter(m => m.dayOfWeek === sourceDay)
    if (sourceMeals.length === 0) { toast('Ese día no tiene comidas todavía', 'warn'); return }
    // Si el día copiado tiene comidas agrupadas como opciones, hay que darles
    // un optionGroup nuevo (distinto del original) mantiendo agrupadas entre
    // sí las que ya lo estaban — si no, la copia compartiría grupo con el
    // día de origen sin que tenga sentido (son días distintos).
    const groupIdMap = new Map<string, string>()
    const copied = sourceMeals.map(m => ({
      ...m, id: newId(), dayOfWeek: selectedDay as number,
      optionGroup: m.optionGroup ? (groupIdMap.get(m.optionGroup) ?? groupIdMap.set(m.optionGroup, newId()).get(m.optionGroup)!) : null,
      items: m.items.map(i => ({ ...i, id: newId() })),
    }))
    setMeals([...meals, ...copied])
    setCopyFromDay('')
    toast(`${copied.length} comida${copied.length === 1 ? '' : 's'} copiada${copied.length === 1 ? '' : 's'} de ${DAY_LABELS[sourceDay]} ✓`, 'ok')
  }

  const addOption = (meal: EditableMeal) => {
    const groupId = meal.optionGroup || newId()
    const siblings = meal.optionGroup ? meals.filter(m => m.optionGroup === groupId) : [meal]
    const nextLetter = String.fromCharCode(65 + siblings.length) // A=65 → B, C, D...
    const updated = meal.optionGroup ? meals : meals.map(m => m.id === meal.id ? { ...m, optionGroup: groupId, optionLabel: m.optionLabel || 'Opción A' } : m)
    const newOption: EditableMeal = {
      id: newId(), name: meal.name, time: meal.time, kcalTarget: meal.kcalTarget, dayOfWeek: meal.dayOfWeek,
      optionGroup: groupId, optionLabel: `Opción ${nextLetter}`, dayType: meal.dayType, items: [],
    }
    setMeals([...updated, newOption])
  }

  const removeFromOptionGroup = (mealId: string) => {
    setMeals(meals.map(m => m.id === mealId ? { ...m, optionGroup: null, optionLabel: null } : m))
  }

  /** Recetario dinámico: solo las recetas realmente usadas en este plan
   * (identificadas por recipeId en los ítems), con los ingredientes ya
   * escalados a las necesidades de este cliente — no la receta base. */
  const dynamicRecetario = () => {
    const groups = new Map<string, { name: string; photoUrl: string | null; steps: string | null; items: EditableItem[] }>()
    for (const meal of meals) {
      for (const item of meal.items) {
        if (!item.recipeId) continue
        const recipe = recipes.find(r => r.id === item.recipeId)
        if (!recipe) continue
        if (!groups.has(item.recipeId)) groups.set(item.recipeId, { name: recipe.name, photoUrl: recipe.photo_url, steps: recipe.steps, items: [] })
        groups.get(item.recipeId)!.items.push(item)
      }
    }
    return Array.from(groups.values())
  }

  const [menuProposalOpen, setMenuProposalOpen] = useState(false)
  /** Añade (o sustituye) las comidas de un menú propuesto, en el día que se está editando. */
  const applyMenuProposal = (proposed: ProposedMeal[], mode: 'add' | 'replace') => {
    const day = selectedDay === 'all' ? null : selectedDay
    const created: EditableMeal[] = proposed.map(p => ({
      id: newId(), name: p.slot.name, time: p.slot.time, kcalTarget: String(p.kcalTarget), dayOfWeek: day,
      optionGroup: null, optionLabel: null, dayType: null, items: p.items,
    }))
    setMeals(prev => [...(mode === 'replace' ? prev.filter(m => m.dayOfWeek !== day) : prev), ...created])
    setMenuProposalOpen(false)
    toast(`Menú añadido: ${created.length} comidas — recuerda guardar el plan ✓`, 'ok')
  }
  /** Añade (o sustituye) una semana entera propuesta: cada día pasa a ser un día del cuadrante semanal. */
  const applyWeekProposal = (days: ProposedMeal[][], mode: 'add' | 'replace') => {
    const created: EditableMeal[] = days.flatMap((day, d) => day.map(p => ({
      id: newId(), name: p.slot.name, time: p.slot.time, kcalTarget: String(p.kcalTarget), dayOfWeek: d,
      optionGroup: null, optionLabel: null, dayType: null, items: p.items,
    })))
    setMeals(prev => [...(mode === 'replace' ? [] : prev), ...created])
    setSelectedDay(0)
    setMenuProposalOpen(false)
    toast(`Semana añadida: ${created.length} comidas — recuerda guardar el plan ✓`, 'ok')
  }
  const addMeal = () => setMeals([...meals, {
    id: newId(), name: 'Comida', time: '', kcalTarget: '', dayOfWeek: selectedDay === 'all' ? null : selectedDay,
    optionGroup: null, optionLabel: null, dayType: null, items: [],
  }])
  const removeMeal = (id: string) => setMeals(meals.filter(m => m.id !== id))
  const updateMeal = (id: string, updates: Partial<EditableMeal>) => setMeals(meals.map(m => m.id === id ? { ...m, ...updates } : m))
  const addItem = (mealId: string) => updateMeal(mealId, {
    items: [...(meals.find(m => m.id === mealId)?.items || []), {
      id: newId(), foodName: '', quantity: '', unit: '', kcal: '', proteinG: '', carbsG: '', fatG: '',
      fiberG: '', sugarG: '', sodiumMg: '', saturatedFatG: '', calciumMg: '', ironMg: '', zincMg: '',
    }],
  })
  const removeItem = (mealId: string, itemId: string) => {
    const meal = meals.find(m => m.id === mealId)
    if (!meal) return
    updateMeal(mealId, { items: meal.items.filter(i => i.id !== itemId) })
  }
  const updateItem = (mealId: string, itemId: string, updates: Partial<EditableItem>) => {
    const meal = meals.find(m => m.id === mealId)
    if (!meal) return
    updateMeal(mealId, { items: meal.items.map(i => i.id === itemId ? { ...i, ...updates } : i) })
  }
  const selectFood = (mealId: string, itemId: string, food: Food) => {
    updateItem(mealId, itemId, {
      foodName: food.name, quantity: '100', unit: 'g',
      kcal: String(food.kcal), proteinG: String(food.proteinG), carbsG: String(food.carbsG), fatG: String(food.fatG),
      fiberG: food.fiberG != null ? String(food.fiberG) : '', sugarG: food.sugarG != null ? String(food.sugarG) : '',
      sodiumMg: food.sodiumMg != null ? String(food.sodiumMg) : '', saturatedFatG: food.saturatedFatG != null ? String(food.saturatedFatG) : '',
      calciumMg: food.calciumMg != null ? String(food.calciumMg) : '', ironMg: food.ironMg != null ? String(food.ironMg) : '',
      zincMg: food.zincMg != null ? String(food.zincMg) : '',
    })
    setOpenSuggestFor(null)
  }

  // Crear un alimento propio sin salir del plan: el que se está escribiendo y no está en el catálogo.
  const [createFoodFor, setCreateFoodFor] = useState<{ mealId: string; itemId: string; draft: FoodDraft } | null>(null)
  const [savingNewFood, setSavingNewFood] = useState(false)
  const saveNewFood = async () => {
    if (!createFoodFor) return
    const { mealId, itemId, draft } = createFoodFor
    let food: Food
    if (demoPlan) {
      // Sin base de datos: el alimento vive solo mientras dure la sesión.
      const c = draftToColumns(draft)
      food = {
        id: `demo-food-${Date.now()}`, name: c.name, category: c.category, kcal: c.kcal, proteinG: c.protein_g, carbsG: c.carbs_g, fatG: c.fat_g,
        fiberG: c.fiber_g, sugarG: c.sugar_g, sodiumMg: c.sodium_mg, saturatedFatG: c.saturated_fat_g,
        calciumMg: c.calcium_mg, ironMg: c.iron_mg, zincMg: c.zinc_mg, reference: 'Añadido por ti', nutricionistaId,
      }
      toast('Modo demo: el alimento no se guarda de verdad', 'ok')
    } else {
      setSavingNewFood(true)
      const r = await createOwnFood(nutricionistaId, draft)
      setSavingNewFood(false)
      if (r.error !== undefined) { toast(r.error, 'warn'); return }
      food = r.food
      toast(`«${food.name}» añadido a tu catálogo ✓`, 'ok')
    }
    setFoods(prev => [...prev, food])
    selectFood(mealId, itemId, food)
    setCreateFoodFor(null)
  }

  const [scanningFor, setScanningFor] = useState<{ mealId: string; itemId: string } | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const handleScanned = (food: ScannedFood) => {
    if (!scanningFor) return
    updateItem(scanningFor.mealId, scanningFor.itemId, {
      foodName: food.name, quantity: '100', unit: 'g',
      kcal: String(food.kcal), proteinG: String(food.proteinG), carbsG: String(food.carbsG), fatG: String(food.fatG),
      fiberG: food.fiberG != null ? String(food.fiberG) : '', sugarG: food.sugarG != null ? String(food.sugarG) : '',
      sodiumMg: food.sodiumMg != null ? String(food.sodiumMg) : '', saturatedFatG: food.saturatedFatG != null ? String(food.saturatedFatG) : '',
      calciumMg: food.calciumMg != null ? String(food.calciumMg) : '', ironMg: food.ironMg != null ? String(food.ironMg) : '',
      zincMg: food.zincMg != null ? String(food.zincMg) : '',
    })
    toast(`"${food.name}" añadido ✓`, 'ok')
    setScanningFor(null)
  }
  const [expandedItem, setExpandedItem] = useState<string | null>(null)

  const [substitutingFor, setSubstitutingFor] = useState<{ mealId: string; itemId: string } | null>(null)
  const [subMatchBy, setSubMatchBy] = useState<MacroKey>('proteinG')
  // 'group' = solo alimentos del mismo grupo de intercambio (mismas raciones); 'all' = cualquiera, igualando un macro.
  const [subScope, setSubScope] = useState<'group' | 'all'>('group')
  const [subQuery, setSubQuery] = useState('')

  // Datos del plato para calcular sustitutos (los campos del editor son texto).
  const substituteItemOf = (item: EditableItem): SubstituteItem => {
    const qty = parseFloat(item.quantity)
    return {
      foodName: item.foodName, grams: Number.isFinite(qty) ? convertQuantity(qty, item.unit, 'g') : null,
      kcal: parseFloat(item.kcal) || 0, proteinG: parseFloat(item.proteinG) || 0, carbsG: parseFloat(item.carbsG) || 0, fatG: parseFloat(item.fatG) || 0,
    }
  }
  const substitutionFor = (item: EditableItem) => suggestSubstitutes({
    item: substituteItemOf(item), foods, scope: subScope, matchBy: subMatchBy, allergies: client.allergies, dislikes: client.foodDislikes,
    candidateFilter: f => foodMatchesTags(f, activeFoodTags),
  })

  const applySubstitution = (mealId: string, item: EditableItem, substitute: Food) => {
    const view = substitutionFor(item)
    const grams = substituteGrams(substitute, substituteItemOf(item), view)
    if (grams == null) {
      toast(`${substitute.name} no aporta nada de ${MACRO_LABELS[view.matchBy]} — prueba a igualar por otro macro`, 'warn')
      return
    }
    const macros = computeMacros(substitute, grams, 'g')
    if (!macros) return
    updateItem(mealId, item.id, {
      foodName: substitute.name, quantity: String(Math.round(grams * 10) / 10), unit: 'g',
      kcal: String(macros.kcal), proteinG: String(macros.proteinG), carbsG: String(macros.carbsG), fatG: String(macros.fatG),
      fiberG: macros.fiberG != null ? String(macros.fiberG) : '', sugarG: macros.sugarG != null ? String(macros.sugarG) : '',
      sodiumMg: macros.sodiumMg != null ? String(macros.sodiumMg) : '', saturatedFatG: macros.saturatedFatG != null ? String(macros.saturatedFatG) : '',
      calciumMg: macros.calciumMg != null ? String(macros.calciumMg) : '', ironMg: macros.ironMg != null ? String(macros.ironMg) : '',
      zincMg: macros.zincMg != null ? String(macros.zincMg) : '',
    })
    toast(`Sustituido por ${substitute.name} (${Math.round(grams * 10) / 10}g) ✓`, 'ok')
    setSubstitutingFor(null); setSubQuery('')
  }

  const addSupplement = () => setSupplements([...supplements, { id: newId(), name: '', dose: '', timing: '', visibleToClient: true }])
  const removeSupplement = (id: string) => setSupplements(supplements.filter(s => s.id !== id))
  const updateSupplement = (id: string, updates: Partial<EditableSupplement>) => setSupplements(supplements.map(s => s.id === id ? { ...s, ...updates } : s))

  if (loading) return <p className="text-muted text-sm">Cargando...</p>

  if (!planId) return (
    <div className="card p-12 text-center max-w-lg">
      <p className="text-muted text-sm mb-4">{personalMode ? 'Todavía no tienes un plan de dieta activo.' : 'Este cliente no tiene plan de dieta activo.'}</p>
      <Button onClick={handleCreatePlan}>Crear plan de dieta</Button>
    </div>
  )

  const targetsEditable = editingTargets || !(parseFloat(kcalTarget) > 0)
  const mealIsEditing = (m: EditableMeal) => editingMeals.has(m.id) || m.items.length === 0
  const openMeal = (id: string) => setEditingMeals(prev => new Set(prev).add(id))
  const closeMeal = (id: string) => setEditingMeals(prev => { const next = new Set(prev); next.delete(id); return next })

  return (
    <div className="max-w-2xl space-y-6">
      <FoodConverterDrawer nutricionistaId={nutricionistaId} demoMode={!!demoPlan} />
      {templates.length > 0 && (
        <div className="card p-4 flex items-center gap-2 flex-wrap">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted">Aplicar plantilla:</span>
          {rankTemplates(templates, templateClient).map(t => {
            const reasons = templateFitReasons(t.plan, templateClient)
            const meta = readTemplateMeta(t.plan)
            const details = [meta.goal ? GOAL_LABELS[meta.goal] : '', ...meta.dietTypes, ...meta.styles].filter(Boolean).join(' · ')
            return (
              <button key={t.id} onClick={() => applyTemplate(t)} title={details || undefined}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium hover:bg-accent/10 hover:text-accent transition-colors text-left ${reasons.length ? 'bg-ok/10 ring-1 ring-ok/30' : 'bg-bg-alt'}`}>
                {t.name}
                {reasons.length > 0 && <span className="block text-[11px] font-normal text-ok">Encaja: {reasons.join(', ').toLowerCase()}</span>}
              </button>
            )
          })}
        </div>
      )}

      {!(parseFloat(kcalTarget) > 0) && meals.length === 0 && (
        <div className="card p-5 bg-accent/5 border-accent/20">
          <p className="font-serif font-bold text-lg">Un plan en tres pasos</p>
          <ol className="mt-2 space-y-1.5 text-sm">
            <li><span className="font-bold text-accent">1.</span> <strong>Pon el objetivo</strong> de kcal y macros: la calculadora metabólica te lo propone, o aplica una plantilla de arriba.</li>
            <li><span className="font-bold text-accent">2.</span> <strong>Añade las comidas</strong> y sus alimentos.</li>
            <li><span className="font-bold text-accent">3.</span> <strong>Revisa</strong> que las barras cuadren con el objetivo y pulsa <strong>Guardar plan</strong>.</li>
          </ol>
          <p className="mt-2 text-xs text-muted">Lo demás (un menú distinto cada día, varias opciones, ON/OFF, suplementos) está en «Opciones avanzadas», más abajo, para cuando lo necesites.</p>
        </div>
      )}

      {!personalMode && <PlanPhasesCard clientId={client.id} nutricionistaId={nutricionistaId} demoMode={!!demoPlan} />}

      {/* Los iconos de alérgeno de cada comida son orientativos: este aviso, encima del plan (resumen y edición), lo dice a la vista. */}
      <AllergyNotice allergies={client.allergies} audience={personalMode ? 'client' : 'pro'} />
      <WeekPrefsSummary prefs={client.weekPrefs} personalMode={personalMode} />

      <div className="card p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <p className="font-semibold text-sm">Objetivo del plan</p>
          {targetsEditable ? (
            <div className="flex items-center gap-3">
              <button onClick={() => setShowCalculator(v => !v)} className="flex items-center gap-1 text-xs font-bold text-accent">
                <Calculator className="w-3.5 h-3.5" /> Calculadora metabólica
              </button>
              {parseFloat(kcalTarget) > 0 && (
                <button onClick={() => { setShowCalculator(false); setEditingTargets(false) }} className="text-xs font-bold text-muted hover:text-ink">Listo</button>
              )}
            </div>
          ) : (
            <button onClick={() => setEditingTargets(true)} className="flex items-center gap-1 text-xs font-bold text-accent">
              <Pencil className="w-3.5 h-3.5" /> Editar
            </button>
          )}
        </div>
        {onUpdateClient && !personalMode && (
          <label className="flex items-start gap-2 cursor-pointer -mt-1">
            <input type="checkbox" className="mt-0.5 accent-accent" checked={client.hideNumbers === true}
              onChange={async e => {
                const hide = e.target.checked
                const ok = await onUpdateClient({ hideNumbers: hide })
                if (ok) toast(hide ? 'Su app ya no muestra calorías ni macros' : 'Su app vuelve a mostrar calorías y macros', 'ok')
              }} />
            <span className="text-xs">
              <span className="font-semibold">Ocultar calorías y macros a este cliente</span>
              <span className="block text-muted">{client.hideNumbers ? 'Ahora mismo su app muestra el plan sin ninguna cifra. Tú lo ves todo.' : 'Si lo marcas, su app muestra el plan (comidas y cantidades) sin ninguna cifra. Tú lo ves todo.'}</span>
            </span>
          </label>
        )}
        {targetsEditable ? (
          <>
        {showCalculator && (
          <MetabolicCalculatorPanel client={client} reproductiveAnswer={embarazoLactancia} reproductiveCheck={reproductiveCheck} onClose={() => setShowCalculator(false)}
            onApply={(result) => {
              setKcalTarget(String(result.kcalTarget)); setProteinG(String(result.proteinG))
              setCarbsG(String(result.carbsG)); setFatG(String(result.fatG)); setFiberG(String(result.fiberG))
              setShowCalculator(false)
              toast('Objetivo de macros aplicado — recuerda guardar el plan ✓', 'ok')
            }} />
        )}
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-3">
          <NumInput label="Kcal" value={kcalTarget} onChange={setKcalTarget} />
          {(() => {
            const kcal = parseFloat(kcalTarget)
            const asPct = macroUnit === '%' && kcal > 0
            const macroField = (label: string, macro: 'proteinG' | 'carbsG' | 'fatG', value: string, set: (v: string) => void) => {
              if (!asPct) return <NumInput key={macro} label={`${label} (g)`} value={value} onChange={set} />
              const pct = gramsToPercent(kcal, parseFloat(value), macro)
              return <NumInput key={macro} label={`${label} (%)`} value={pct == null ? '' : String(pct)}
                onChange={v => { const g = percentToGrams(kcal, parseFloat(v), macro); set(g == null ? '' : String(g)) }} />
            }
            return (<>
              {macroField('Proteína', 'proteinG', proteinG, setProteinG)}
              {macroField('Carbos', 'carbsG', carbsG, setCarbsG)}
              {macroField('Grasas', 'fatG', fatG, setFatG)}
            </>)
          })()}
          <NumInput label="Fibra (g)" value={fiberG} onChange={setFiberG} />
        </div>
        {parseFloat(kcalTarget) > 0 && (() => {
          const kcal = parseFloat(kcalTarget)
          const total = percentTotal(kcal, { proteinG: parseFloat(proteinG), carbsG: parseFloat(carbsG), fatG: parseFloat(fatG) })
          return (
            <div className="flex items-center justify-between gap-3 flex-wrap -mt-1">
              <div className="flex items-center gap-1.5" role="group" aria-label="Unidad de los macros">
                <span className="text-xs text-muted">Macros en</span>
                {(['g', '%'] as const).map(u => (
                  <button key={u} onClick={() => setMacroUnit(u)} aria-pressed={macroUnit === u}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${macroUnit === u ? 'bg-ink text-white' : 'bg-bg-alt text-muted hover:text-ink'}`}>
                    {u === 'g' ? 'gramos' : '% de las kcal'}
                  </button>
                ))}
              </div>
              {total != null && (
                <p className={`text-xs ${Math.abs(total - 100) <= 3 ? 'text-muted' : 'text-warn'}`}>
                  Reparto: {total}% de las kcal{Math.abs(total - 100) > 3 ? ' (no suma 100)' : ''}
                </p>
              )}
            </div>
          )
        })()}
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">Consejo del nutricionista</label>
          <textarea value={advice} onChange={e => setAdvice(e.target.value)} rows={2}
            className="w-full px-3.5 py-2.5 bg-bg border border-border rounded-xl text-sm outline-none resize-none focus:ring-2 focus:ring-accent/20 focus:border-accent" />
        </div>
          </>
        ) : (
          <>
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-3">
          {([['Kcal', kcalTarget, ''], ['Proteína', proteinG, 'g'], ['Carbos', carbsG, 'g'], ['Grasas', fatG, 'g'], ['Fibra', fiberG, 'g']] as const).map(([label, value, unit]) => (
            <div key={label}>
              <p className="font-serif font-bold text-2xl leading-tight">{value || '—'}{value && unit ? <span className="text-sm font-sans font-normal text-muted"> {unit}</span> : null}</p>
              <p className="text-xs text-muted">{label}</p>
            </div>
          ))}
        </div>
        {advice.trim() ? (
          <p className="text-sm text-muted italic border-l-2 border-accent/40 pl-3">“{advice.trim()}”</p>
        ) : (
          <p className="text-xs text-muted">Sin consejo para el cliente — puedes añadirlo en «Editar».</p>
        )}
          </>
        )}
        {(() => {
          // Solo una comida por hueco: si hay opciones intercambiables,
          // cuenta la primera — son alternativas del mismo hueco, no
          // comidas que se suman todas el mismo día. Si hay carb cycling,
          // solo cuenta el tipo de día elegido en el selector de abajo (si
          // no, ON y OFF se sumarían como si se comieran las dos a la vez).
          const oneOptionPerSlot = Array.from(new Map(macroMeals.map(m => [m.optionGroup || m.id, m])).values())
          const dailyTotals = sumMealsMacros(oneOptionPerSlot)
          if (dailyTotals.kcal === 0) return null
          return (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                  Suma de {selectedDay === 'all' ? 'las comidas' : `${DAY_LABELS[selectedDay as number]}`} vs. objetivo
                </p>
                {fitTargets.kcal > 0 && Math.abs(dailyTotals.kcal - fitTargets.kcal) / fitTargets.kcal > 0.02 && (
                  <button type="button" onClick={openFitPreview} className="text-xs font-bold text-accent hover:underline">
                    Ajustar comidas al objetivo
                  </button>
                )}
                {usesCarbCycling && (
                  <div className="flex gap-1">
                    {(['all', 'on', 'off'] as const).map(v => (
                      <button key={v} type="button" onClick={() => setSelectedDayType(v)}
                        className={`px-2 py-0.5 rounded-md text-xs font-semibold transition-colors ${
                          selectedDayType === v ? 'bg-ink text-white' : 'bg-bg-alt text-muted hover:text-ink'
                        }`}>
                        {v === 'all' ? 'Cualquiera' : v === 'on' ? '🔥 ON' : '🌙 OFF'}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {usesCarbCycling && selectedDayType === 'all' && (
                <p className="text-xs text-muted -mt-1">Solo cuentan las comidas de "cualquier tipo" — elige ON u OFF para ver el total de ese día.</p>
              )}
              <MacroProgressBar label="Kcal" actual={dailyTotals.kcal} target={parseFloat(kcalTarget) || 0} unit="" />
              <MacroProgressBar label="Proteína" actual={dailyTotals.proteinG} target={parseFloat(proteinG) || 0} unit="g" />
              <MacroProgressBar label="Carbohidratos" actual={dailyTotals.carbsG} target={parseFloat(carbsG) || 0} unit="g" />
              <MacroProgressBar label="Grasas" actual={dailyTotals.fatG} target={parseFloat(fatG) || 0} unit="g" />
              <MacroProgressBar label="Fibra" actual={dailyTotals.fiberG} target={parseFloat(fiberG) || 0} unit="g" />
            </div>
          )
        })()}
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <p className="font-semibold text-sm">Comidas</p>
          <div className="flex items-center gap-2">
            {advanced && selectedDay !== 'all' && (
              <select value={copyFromDay} onChange={e => { setCopyFromDay(e.target.value); if (e.target.value !== '') copyDayMeals() }}
                className="px-2 py-1.5 bg-bg border border-border rounded-lg text-xs outline-none focus:ring-2 focus:ring-accent/20">
                <option value="">Copiar comidas de...</option>
                {DAY_LABELS.map((label, i) => i !== selectedDay && meals.some(m => m.dayOfWeek === i) && (
                  <option key={i} value={i}>{label}</option>
                ))}
              </select>
            )}
            <button onClick={addMeal} className="flex items-center gap-1 text-xs font-bold text-accent"><Plus className="w-3.5 h-3.5" /> Añadir comida</button>
            <button onClick={() => setMenuProposalOpen(true)} title="Arma un día con tus recetas, ajustado al objetivo del plan"
              className="flex items-center gap-1 text-xs font-bold text-accent"><ChefHat className="w-3.5 h-3.5" /> Proponer menú</button>
            <button onClick={() => setImportOpen(true)} title="Importar comidas desde un Excel o CSV, en vez de meterlas a mano"
              className="flex items-center gap-1 text-xs font-bold text-muted hover:text-accent"><FileSpreadsheet className="w-3.5 h-3.5" /> Importar</button>
          </div>
        </div>

        {!advanced ? (
          <button type="button" onClick={() => setAdvancedWanted(true)}
            className="w-full flex items-center justify-between gap-3 rounded-xl border border-dashed border-border px-4 py-3 text-left hover:border-accent/40 hover:bg-bg-alt/50 transition-colors">
            <span className="min-w-0">
              <span className="block text-sm font-semibold">Opciones avanzadas</span>
              <span className="block text-xs text-muted">Un menú distinto cada día, varias opciones para una comida, días de entrenamiento y descanso (ON/OFF) y suplementos.</span>
            </span>
            <ChevronDown className="w-4 h-4 text-muted flex-shrink-0" />
          </button>
        ) : (
          <>
          {!planUsesAdvanced && (
            <button type="button" onClick={hideAdvanced} className="flex items-center gap-1 text-xs font-semibold text-muted hover:text-ink">
              <ChevronUp className="w-3.5 h-3.5" /> Ocultar opciones avanzadas
            </button>
          )}
        <div className="flex gap-1 overflow-x-auto pb-1">
          <button onClick={() => setSelectedDay('all')}
            className={`flex-shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              selectedDay === 'all' ? 'bg-ink text-white' : 'bg-bg-alt text-muted hover:text-ink'
            }`}>
            Todos los días{meals.filter(m => m.dayOfWeek == null).length > 0 ? ` (${meals.filter(m => m.dayOfWeek == null).length})` : ''}
          </button>
          {DAY_LABELS.map((label, i) => (
            <button key={i} onClick={() => setSelectedDay(i)}
              className={`flex-shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                selectedDay === i ? 'bg-ink text-white' : 'bg-bg-alt text-muted hover:text-ink'
              }`}>
              {label}{meals.filter(m => m.dayOfWeek === i).length > 0 ? ` (${meals.filter(m => m.dayOfWeek === i).length})` : ''}
            </button>
          ))}
        </div>
        {selectedDay !== 'all' && usesWeeklyMenu && (
          <p className="text-xs text-muted -mt-1.5">
            Se muestran las comidas de {DAY_LABELS[selectedDay as number]}, más las de "Todos los días" si las hay.
          </p>
        )}
          </>
        )}

        {visibleMeals.length === 0 && (
          <div className="bg-card border border-dashed border-border rounded-2xl p-6 text-center">
            <p className="text-muted text-sm">
              {selectedDay === 'all' ? 'Sin comidas fijas para todos los días.' : `Sin comidas para ${DAY_LABELS[selectedDay as number]}.`}
              {' '}Pulsa "Añadir comida" o copia las de otro día.
            </p>
          </div>
        )}

        {mealGroups.map(group => {
          const isGroup = !!group[0].optionGroup
          return (
            <div key={group[0].optionGroup || group[0].id} className={isGroup ? 'border-2 border-dashed border-accent/30 rounded-2xl p-3 space-y-3' : ''}>
              {isGroup && (
                <div className="flex items-center justify-between px-1">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-accent uppercase tracking-wider">
                    <Layers className="w-3.5 h-3.5" /> Opciones intercambiables
                  </p>
                  <button onClick={() => addOption(group[0])} className="flex items-center gap-1 text-xs font-bold text-accent">
                    <Plus className="w-3.5 h-3.5" /> Añadir opción
                  </button>
                </div>
              )}
              {group.map(meal => !mealIsEditing(meal) ? (
                <MealSummary key={meal.id} meal={meal} isGroup={isGroup} allergies={client.allergies} medication={medicacion}
                  personalMode={personalMode} onEdit={() => openMeal(meal.id)} />
              ) : (
          <div key={meal.id} className="card p-4 space-y-3">
            <div className="flex items-center gap-2 flex-wrap">
              {isGroup && (
                <input value={meal.optionLabel || ''} onChange={e => updateMeal(meal.id, { optionLabel: e.target.value })} placeholder="Opción A"
                  className="w-28 px-2.5 py-2 bg-bg border border-border rounded-lg text-xs font-semibold outline-none focus:ring-2 focus:ring-accent/20" />
              )}
              <input value={meal.name} onChange={e => updateMeal(meal.id, { name: e.target.value })} placeholder="Nombre (ej. Desayuno)"
                className="flex-1 px-3 py-2 bg-bg border border-border rounded-lg text-sm outline-none focus:ring-2 focus:ring-accent/20" />
              <input type="time" value={meal.time} onChange={e => updateMeal(meal.id, { time: e.target.value })}
                className="w-28 px-3 py-2 bg-bg border border-border rounded-lg text-sm outline-none focus:ring-2 focus:ring-accent/20" />
              <input type="number" value={meal.kcalTarget} onChange={e => updateMeal(meal.id, { kcalTarget: e.target.value })} placeholder="Kcal"
                className="w-20 px-3 py-2 bg-bg border border-border rounded-lg text-sm outline-none focus:ring-2 focus:ring-accent/20" />
              {advanced && (<>
              <select value={meal.dayOfWeek ?? ''} onChange={e => updateMeal(meal.id, { dayOfWeek: e.target.value === '' ? null : parseInt(e.target.value, 10) })}
                title="Día de la semana"
                className="px-2 py-2 bg-bg border border-border rounded-lg text-xs outline-none focus:ring-2 focus:ring-accent/20">
                <option value="">Todos los días</option>
                {DAY_LABELS.map((label, i) => <option key={i} value={i}>{label}</option>)}
              </select>
              <select value={meal.dayType ?? ''} onChange={e => updateMeal(meal.id, { dayType: e.target.value === '' ? null : e.target.value as 'on' | 'off' })}
                title="Carb cycling: día de entrenamiento (ON) o de descanso (OFF)"
                className="px-2 py-2 bg-bg border border-border rounded-lg text-xs outline-none focus:ring-2 focus:ring-accent/20">
                <option value="">Cualquier tipo</option>
                <option value="on">🔥 Día ON</option>
                <option value="off">🌙 Día OFF</option>
              </select>
              {isGroup ? (
                <button onClick={() => removeFromOptionGroup(meal.id)} title="Quitar de opciones" className="p-2 text-muted hover:text-warn"><X className="w-4 h-4" /></button>
              ) : (
                <button onClick={() => addOption(meal)} title="Convertir en opciones intercambiables" className="p-2 text-muted hover:text-accent"><Layers className="w-4 h-4" /></button>
              )}
              </>)}
              {meal.items.length > 0 && (
                <button onClick={() => closeMeal(meal.id)} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold text-accent hover:bg-accent/10 transition-colors">
                  <Check className="w-3.5 h-3.5" /> Listo
                </button>
              )}
              <button onClick={() => removeMeal(meal.id)} className="p-2 text-muted hover:text-warn"><Trash2 className="w-4 h-4" /></button>
            </div>
            <div className="space-y-2">
              {meal.items.map(item => {
                const allergenHit = detectAllergenConflict(client.allergies, item.foodName)
                const dislikeHit = dislikeMatch(client.foodDislikes, item.foodName)
                const drugHit = detectDrugInteraction(medicacion, item.foodName)
                const suggestions = openSuggestFor === item.id && item.foodName.trim().length > 0
                  ? foods.filter(f => f.name.toLowerCase().includes(item.foodName.toLowerCase()) && foodMatchesTags(f, activeFoodTags)).slice(0, 6)
                  : []
                const isExpanded = expandedItem === item.id
                const hasExtra = item.fiberG || item.sugarG || item.sodiumMg || item.saturatedFatG || item.calciumMg || item.ironMg || item.zincMg
                return (
                  <div key={item.id}>
                    <div className="flex items-center gap-2 flex-wrap">
                      <div className="relative flex-1 min-w-[140px]">
                        <input value={item.foodName}
                          onChange={e => updateItem(meal.id, item.id, { foodName: e.target.value })}
                          onFocus={() => setOpenSuggestFor(item.id)}
                          onBlur={() => setTimeout(() => setOpenSuggestFor(null), 150)}
                          placeholder="Alimento"
                          className="w-full px-2.5 py-1.5 bg-bg border border-border rounded-lg text-xs outline-none focus:ring-2 focus:ring-accent/20" />
                        {openSuggestFor === item.id && item.foodName.trim().length > 0 && (
                          <div className="absolute z-10 top-full left-0 right-0 mt-1 bg-card border border-border rounded-lg shadow-lg max-h-52 overflow-y-auto">
                            <FoodTagFilterPills active={activeFoodTags} onToggle={toggleFoodTag} />
                            {suggestions.length === 0 ? (
                              <p className="px-2.5 py-2 text-xs text-muted">Sin resultados con estos filtros.</p>
                            ) : suggestions.map(f => (
                              <button key={f.id} type="button" onMouseDown={() => selectFood(meal.id, item.id, f)}
                                className="w-full text-left px-2.5 py-1.5 text-xs hover:bg-accent/10 hover:text-accent transition-colors flex items-center justify-between gap-2">
                                <span className="flex items-center gap-1.5 min-w-0">
                                  <span className="truncate">{f.name}</span>
                                  <FoodTagBadges food={f} />
                                </span>
                                <span className="text-muted flex-shrink-0">{f.kcal} kcal/100g</span>
                              </button>
                            ))}
                            {!foods.some(f => normalizeFoodName(f.name) === normalizeFoodName(item.foodName)) && (
                              <button type="button" onMouseDown={() => setCreateFoodFor({ mealId: meal.id, itemId: item.id, draft: blankFoodDraft(item.foodName.trim()) })}
                                className="w-full text-left px-2.5 py-1.5 text-xs font-bold text-accent border-t border-border hover:bg-accent/10 transition-colors flex items-center gap-1.5">
                                <Plus className="w-3.5 h-3.5 flex-shrink-0" /> <span className="truncate">Crear «{item.foodName.trim()}» como alimento propio</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                      <input value={item.quantity} onChange={e => updateItem(meal.id, item.id, { quantity: e.target.value })} placeholder="Cant."
                        className="w-16 px-2.5 py-1.5 bg-bg border border-border rounded-lg text-xs outline-none focus:ring-2 focus:ring-accent/20" />
                      <input value={item.unit} onChange={e => updateItem(meal.id, item.id, { unit: e.target.value })} placeholder="Unidad"
                        className="w-16 px-2.5 py-1.5 bg-bg border border-border rounded-lg text-xs outline-none focus:ring-2 focus:ring-accent/20" />
                      <button onClick={() => setScanningFor({ mealId: meal.id, itemId: item.id })} title="Escanear código de barras"
                        className="p-1.5 text-muted hover:text-accent flex-shrink-0"><Barcode className="w-3.5 h-3.5" /></button>
                      <button onClick={() => {
                        const isOpen = substitutingFor?.itemId === item.id
                        setSubstitutingFor(isOpen ? null : { mealId: meal.id, itemId: item.id })
                        setSubQuery('')
                      }} title="Sustituir por un alimento equivalente"
                        className="p-1.5 text-muted hover:text-accent flex-shrink-0"><Repeat className="w-3.5 h-3.5" /></button>
                      <button onClick={() => setExpandedItem(isExpanded ? null : item.id)}
                        title="Nutrientes ampliados (fibra, azúcares, sodio, grasas saturadas)"
                        className={`p-1.5 flex-shrink-0 ${hasExtra ? 'text-accent' : 'text-muted hover:text-accent'}`}>
                        <FlaskConical className="w-3.5 h-3.5" />
                      </button>
                      {allergenHit && (
                        <span title={`${personalMode ? 'Posible alérgeno para ti' : 'Posible alérgeno para este cliente'}: ${allergenHit.replace('_', ' ')}`} className="flex-shrink-0 text-warn">
                          <AlertTriangle className="w-3.5 h-3.5" />
                        </span>
                      )}
                      {dislikeHit && (
                        <span title={`${personalMode ? 'No te gusta' : 'No le gusta a este cliente'}: ${dislikeHit}`} className="flex-shrink-0 text-notice">
                          <ThumbsDown className="w-3.5 h-3.5" />
                        </span>
                      )}
                      {drugHit && (
                        <span title={drugHit.warning} className="flex-shrink-0 text-warn">
                          <Pill className="w-3.5 h-3.5" />
                        </span>
                      )}
                      <button onClick={() => removeItem(meal.id, item.id)} className="p-1.5 text-muted hover:text-warn"><Trash2 className="w-3.5 h-3.5" /></button>
                    </div>
                    {isExpanded && (
                      <div className="flex items-center gap-2 mt-1.5 pl-1 flex-wrap">
                        <button onClick={() => setExpandedItem(null)} className="text-muted"><ChevronUp className="w-3 h-3" /></button>
                        <MicroInput label="Fibra (g)" value={item.fiberG} onChange={v => updateItem(meal.id, item.id, { fiberG: v })} />
                        <MicroInput label="Azúcares (g)" value={item.sugarG} onChange={v => updateItem(meal.id, item.id, { sugarG: v })} />
                        <MicroInput label="Sodio (mg)" value={item.sodiumMg} onChange={v => updateItem(meal.id, item.id, { sodiumMg: v })} />
                        <MicroInput label="Sat. (g)" value={item.saturatedFatG} onChange={v => updateItem(meal.id, item.id, { saturatedFatG: v })} />
                        <MicroInput label="Calcio (mg)" value={item.calciumMg} onChange={v => updateItem(meal.id, item.id, { calciumMg: v })} />
                        <MicroInput label="Hierro (mg)" value={item.ironMg} onChange={v => updateItem(meal.id, item.id, { ironMg: v })} />
                        <MicroInput label="Zinc (mg)" value={item.zincMg} onChange={v => updateItem(meal.id, item.id, { zincMg: v })} />
                      </div>
                    )}
                    {!isExpanded && hasExtra && (
                      <button onClick={() => setExpandedItem(item.id)} className="flex items-center gap-1 text-xs text-muted hover:text-accent mt-0.5 pl-1">
                        <ChevronDown className="w-3 h-3" /> fibra {item.fiberG || 0}g · azúc. {item.sugarG || 0}g · sodio {item.sodiumMg || 0}mg · sat. {item.saturatedFatG || 0}g
                        {(item.calciumMg || item.ironMg || item.zincMg) ? ` · Ca ${item.calciumMg || 0}mg · Fe ${item.ironMg || 0}mg · Zn ${item.zincMg || 0}mg` : ''}
                      </button>
                    )}
                    {substitutingFor?.itemId === item.id && (() => {
                      const subItem = substituteItemOf(item)
                      const view = substitutionFor(item)
                      const row = (f: Food, grams: number | null, key: string) => {
                        const clash = detectAllergenConflict(client.allergies, f.name)
                        return (
                          <button key={key} type="button" onMouseDown={() => applySubstitution(meal.id, item, f)}
                            className="w-full text-left px-2.5 py-1.5 text-xs hover:bg-accent/10 hover:text-accent transition-colors flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 min-w-0">
                              <span className="truncate">{f.name}</span>
                              <FoodTagBadges food={f} />
                              {clash && <span title={`Choca con las alergias del cliente (${clash})`} className="text-warn flex-shrink-0"><AlertTriangle className="w-3 h-3" /></span>}
                            </span>
                            <span className="text-muted flex-shrink-0">{grams != null ? `≈ ${grams}g` : 'sin ese macro'}</span>
                          </button>
                        )
                      }
                      return (
                      <div className="mt-1.5 pl-1 pr-1 pt-2 border-t border-border space-y-2">
                        {view.group && (
                          <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label="Qué alimentos sugerir">
                            <span className="text-xs font-semibold uppercase tracking-wider text-muted">Sugerir</span>
                            {([['group', `Mismo grupo (${view.group.label})`], ['all', 'Todos']] as const).map(([id, label]) => (
                              <button key={id} onClick={() => setSubScope(id)} aria-pressed={subScope === id}
                                className={`px-2 py-1 rounded-md text-xs font-medium transition-colors ${subScope === id ? 'bg-ink text-white' : 'bg-bg-alt text-muted hover:text-ink'}`}>
                                {label}
                              </button>
                            ))}
                          </div>
                        )}
                        {view.grouped && view.group ? (
                          <p className="text-xs text-muted">
                            Ahora: <strong className="text-ink">{view.rations != null ? `${String(view.rations).replace('.', ',')} ${view.rations === 1 ? 'ración' : 'raciones'}` : view.group.label}</strong> de {view.group.label.toLowerCase()}.
                            {' '}Una ración = {view.group.rationText}. Cada sugerencia da las mismas raciones.
                          </p>
                        ) : (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-semibold uppercase tracking-wider text-muted">Igualar por</span>
                            {(['proteinG', 'kcal', 'carbsG', 'fatG'] as MacroKey[]).map(k => (
                              <button key={k} onClick={() => setSubMatchBy(k)}
                                className={`px-2 py-1 rounded-md text-xs font-medium transition-colors ${
                                  subMatchBy === k ? 'bg-ink text-white' : 'bg-bg-alt text-muted hover:text-ink'
                                }`}>
                                {MACRO_LABELS[k]}
                              </button>
                            ))}
                          </div>
                        )}
                        <div className="relative">
                          <input value={subQuery} onChange={e => setSubQuery(e.target.value)}
                            placeholder={`Busca un sustituto para "${item.foodName}"...`} autoFocus
                            className="w-full px-2.5 py-1.5 bg-bg border border-border rounded-lg text-xs outline-none focus:ring-2 focus:ring-accent/20" />
                          <div className="absolute z-10 top-full left-0 right-0 mt-1 bg-card border border-border rounded-lg shadow-lg max-h-52 overflow-y-auto">
                            <FoodTagFilterPills active={activeFoodTags} onToggle={toggleFoodTag} />
                            {subQuery.trim().length === 0 ? (
                              <>
                                <p className="px-2.5 pt-1.5 pb-1 text-xs font-semibold uppercase tracking-wider text-muted">
                                  {view.grouped ? 'Del mismo grupo' : 'Sugeridos por macros parecidos'}
                                </p>
                                {view.suggestions.length === 0 && <p className="px-2.5 py-2 text-xs text-muted">Sin sugerencias{view.grouped ? ' en este grupo' : ''}.</p>}
                                {view.suggestions.map(({ food: f, grams }) => row(f, grams, f.id))}
                                {view.hiddenByDislike > 0 && (
                                  <p className="px-2.5 py-1.5 text-xs text-muted border-t border-border">
                                    {view.hiddenByDislike} {view.hiddenByDislike === 1 ? 'alimento oculto' : 'alimentos ocultos'} porque no le gustan.
                                  </p>
                                )}
                                {view.hiddenByAllergy > 0 && (
                                  <p className="px-2.5 py-1.5 text-xs text-muted border-t border-border">
                                    {view.hiddenByAllergy} {view.hiddenByAllergy === 1 ? 'alimento oculto' : 'alimentos ocultos'} por las alergias del cliente.
                                  </p>
                                )}
                              </>
                            ) : (
                              foods.filter(f => f.name.toLowerCase().includes(subQuery.toLowerCase()) && f.name !== item.foodName && foodMatchesTags(f, activeFoodTags)).slice(0, 6)
                                .map(f => row(f, substituteGrams(f, subItem, view), f.id))
                            )}
                          </div>
                        </div>
                      </div>
                      )
                    })()}
                  </div>
                )
              })}
              <button onClick={() => addItem(meal.id)} className="flex items-center gap-1 text-xs text-muted hover:text-accent"><Plus className="w-3 h-3" /> Añadir alimento</button>
            </div>

            {meal.items.length > 0 && (() => {
              const totals = sumItemMacros(meal.items)
              return (
                <div className="flex items-center gap-3 text-xs bg-bg-alt rounded-xl px-3 py-2">
                  <span className="font-semibold uppercase tracking-wider text-muted text-xs">Total comida</span>
                  <span><strong>{Math.round(totals.kcal)}</strong> kcal</span>
                  <span><strong>{Math.round(totals.proteinG * 10) / 10}</strong>g prot.</span>
                  <span><strong>{Math.round(totals.carbsG * 10) / 10}</strong>g carbos</span>
                  <span><strong>{Math.round(totals.fatG * 10) / 10}</strong>g grasas</span>
                  <span><strong>{Math.round(totals.fiberG * 10) / 10}</strong>g fibra</span>
                </div>
              )
            })()}

            <div className="pt-2 border-t border-border flex items-center gap-2 flex-wrap">
              {recipes.length > 0 && (
                <select defaultValue="" onChange={e => {
                  const recipe = recipes.find(r => r.id === e.target.value)
                  if (recipe) insertRecipe(meal.id, recipe)
                  e.target.value = ''
                }} className="max-w-full px-2.5 py-1.5 bg-bg border border-border rounded-lg text-xs outline-none focus:ring-2 focus:ring-accent/20">
                  <option value="" disabled>Insertar receta...</option>
                  {recipes.map(r => {
                    const issues = weekFitIssues(r, client.weekPrefs)
                    return <option key={r.id} value={r.id}>{issues.length ? `⚠ ${r.name} (${issues.join('; ').toLowerCase()})` : r.name}</option>
                  })}
                </select>
              )}
              {savingRecipeFor === meal.id ? (
                <>
                  <input value={recipeNameDraft} onChange={e => setRecipeNameDraft(e.target.value)} placeholder="Nombre de la receta" autoFocus
                    className="px-2.5 py-1.5 bg-bg border border-border rounded-lg text-xs outline-none focus:ring-2 focus:ring-accent/20 w-40" />
                  <button onClick={() => saveMealAsRecipe(meal.id, recipeNameDraft)} className="px-2.5 py-1.5 bg-ink text-white rounded-lg text-xs font-semibold">Guardar</button>
                  <button onClick={() => { setSavingRecipeFor(null); setRecipeNameDraft('') }} className="text-xs text-muted hover:text-warn">Cancelar</button>
                </>
              ) : (
                <button onClick={() => { setSavingRecipeFor(meal.id); setRecipeNameDraft(meal.name) }}
                  className="flex items-center gap-1 text-xs text-muted hover:text-accent">
                  <ChefHat className="w-3.5 h-3.5" /> Guardar esta comida como receta
                </button>
              )}
            </div>
          </div>
              ))}
            </div>
          )
        })}
      </div>

      <ShoppingListPreview meals={meals} />

      {advanced && <div className="space-y-3">
        <div className="flex items-center justify-between">
          <p className="font-semibold text-sm">Suplementación</p>
          <button onClick={addSupplement} className="flex items-center gap-1 text-xs font-bold text-accent"><Plus className="w-3.5 h-3.5" /> Añadir</button>
        </div>
        {supplements.map(sup => (
          <div key={sup.id} className="card p-3 flex items-center gap-2 flex-wrap">
            <input value={sup.name} onChange={e => updateSupplement(sup.id, { name: e.target.value })} placeholder="Nombre"
              className="flex-1 min-w-[120px] px-2.5 py-1.5 bg-bg border border-border rounded-lg text-xs outline-none focus:ring-2 focus:ring-accent/20" />
            <input value={sup.dose} onChange={e => updateSupplement(sup.id, { dose: e.target.value })} placeholder="Dosis"
              className="w-24 px-2.5 py-1.5 bg-bg border border-border rounded-lg text-xs outline-none focus:ring-2 focus:ring-accent/20" />
            <input value={sup.timing} onChange={e => updateSupplement(sup.id, { timing: e.target.value })} placeholder="Cuándo"
              className="w-24 px-2.5 py-1.5 bg-bg border border-border rounded-lg text-xs outline-none focus:ring-2 focus:ring-accent/20" />
            <button onClick={() => updateSupplement(sup.id, { visibleToClient: !sup.visibleToClient })}
              className="p-1.5 text-muted hover:text-ink" title={personalMode
                ? (sup.visibleToClient ? 'Visible en tu seguimiento diario' : 'Oculto en tu seguimiento diario')
                : (sup.visibleToClient ? 'Visible para el cliente' : 'Oculto para el cliente')}>
              {sup.visibleToClient ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            </button>
            <button onClick={() => removeSupplement(sup.id)} className="p-1.5 text-muted hover:text-warn"><Trash2 className="w-3.5 h-3.5" /></button>
          </div>
        ))}
      </div>}

      {(recipes.length > 0 || editingRecipe) && (
        <div className="space-y-3">
          <button onClick={() => setRecipesOpen(v => !v)} aria-expanded={recipesOpen || !!editingRecipe}
            className="w-full flex items-center justify-between card px-5 py-3.5 hover:border-accent/40 transition-colors">
            <span className="font-semibold text-sm flex items-center gap-2"><ChefHat className="w-4 h-4 text-muted" /> Recetario <span className="text-muted font-normal">({recipes.length})</span></span>
            {(recipesOpen || editingRecipe) ? <ChevronUp className="w-4 h-4 text-muted" /> : <ChevronDown className="w-4 h-4 text-muted" />}
          </button>
          {(recipesOpen || editingRecipe) && (
            <>
          {editingRecipe && (
            <RecipeEditorPanel nutricionistaId={nutricionistaId} demoMode={!!demoPlan} foods={foods}
              initial={editingRecipe} onClose={() => setEditingRecipe(null)}
              onSaved={() => { setEditingRecipe(null); loadRecipes() }} />
          )}

          {recipes.length > 0 && (() => {
            const cats = usedCategories(recipes)
            const byCategory = filterByCategories(recipes, recipeCategories)
            const shownRecipes = onlyFitting ? byCategory.filter(r => weekFitIssues(r, client.weekPrefs).length === 0) : byCategory
            const systemRecipes = shownRecipes.filter(r => r.nutricionista_id === null)
            const ownRecipes = shownRecipes.filter(r => r.nutricionista_id !== null)
            return (
              <div className="space-y-3">
                {(cats.length > 0 || hasWeekPrefs) && (
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Categorías de recetas">
                    {cats.map(c => (
                      <button key={c.id} aria-pressed={recipeCategories.includes(c.id)}
                        onClick={() => setRecipeCategories(prev => prev.includes(c.id) ? prev.filter(x => x !== c.id) : [...prev, c.id])}
                        className={`px-2.5 py-1 rounded-full text-xs font-semibold transition-colors ${recipeCategories.includes(c.id) ? 'bg-ink text-card' : 'bg-card border border-border text-ink hover:border-accent/50'}`}>{c.label}</button>
                    ))}
                    {hasWeekPrefs && (
                      <button aria-pressed={onlyFitting} onClick={() => setOnlyFitting(v => !v)}
                        className={`px-2.5 py-1 rounded-full text-xs font-semibold transition-colors ${onlyFitting ? 'bg-ok text-white' : 'bg-ok/10 text-ok hover:bg-ok/20'}`}>
                        {personalMode ? 'Solo las que encajan con tu semana' : 'Solo las que encajan con su semana'}
                      </button>
                    )}
                  </div>
                )}
                {shownRecipes.length === 0 && <p className="text-xs text-muted">Ninguna receta encaja con ese filtro.</p>}
                {systemRecipes.length > 0 && (
                  <RecipeGroup title="Recetas del sistema" recipes={systemRecipes} onCopy={copyRecipe} issuesFor={r => weekFitIssues(r, client.weekPrefs)} />
                )}
                {ownRecipes.length > 0 && (
                  <RecipeGroup title="Tus recetas" recipes={ownRecipes} onDelete={deleteRecipe} onSetPhoto={setRecipePhoto} issuesFor={r => weekFitIssues(r, client.weekPrefs)}
                    onEdit={setEditingRecipe} nutricionistaId={nutricionistaId} demoMode={!!demoPlan} />
                )}
                <div className="flex items-center gap-3 flex-wrap">
                  <button onClick={() => printRecipeBook(nutricionistaName || 'Tu nutricionista', recipes.map(r => ({
                    name: r.name, photoUrl: r.photo_url, steps: r.steps, items: (r.items as EditableItem[] | null) || [],
                  })), { logoUrl: nutricionistaLogoUrl, accentColor: nutricionistaAccentColor })} className="flex items-center gap-1.5 text-xs font-bold text-accent">
                    <BookOpen className="w-3.5 h-3.5" /> Descargar recetario en PDF
                  </button>
                  {dynamicRecetario().length > 0 && (
                    <button onClick={() => printRecipeBook(nutricionistaName || 'Tu nutricionista', dynamicRecetario(), { logoUrl: nutricionistaLogoUrl, accentColor: nutricionistaAccentColor })}
                      className="flex items-center gap-1.5 text-xs font-bold text-accent" title={personalMode ? 'Solo las recetas usadas en este plan, con las cantidades ya ajustadas a tus necesidades' : 'Solo las recetas usadas en este plan, con las cantidades ya ajustadas a este cliente'}>
                      <BookOpen className="w-3.5 h-3.5" /> Recetario de este plan ({dynamicRecetario().length})
                    </button>
                  )}
                </div>
              </div>
            )
          })()}
            </>
          )}
        </div>
      )}

      {templateFormOpen && (
        <div className="card p-4 flex items-center gap-2 flex-wrap">
          <input value={templateName} onChange={e => setTemplateName(e.target.value)} placeholder="Nombre de la plantilla" autoFocus
            className="flex-1 min-w-[10rem] px-3 py-2 bg-bg border border-border rounded-lg text-sm outline-none focus:ring-2 focus:ring-accent/20" />
          <Button size="sm" onClick={async () => { if (await handleSaveTemplate()) setTemplateFormOpen(false) }}><BookmarkPlus className="w-3.5 h-3.5" /> Guardar plantilla</Button>
          <Button size="sm" variant="ghost" onClick={() => setTemplateFormOpen(false)}>Cancelar</Button>
        </div>
      )}

      {planId && (
        <PlanVersions planId={planId} demoMode={!!demoPlan} refreshKey={savedTick}
          evaluateSnapshot={s => evaluateTargets(guardProfile, client.goal, lastWeightKg, { kcal: s.kcal_target, proteinG: s.protein_g, carbsG: s.carbs_g, fatG: s.fat_g })}
          onRestored={async () => { await loadPlan(); setSavedTick(t => t + 1) }} />
      )}

      {planId && (
        <PlanHistory clientId={client.id} nutricionistaId={nutricionistaId} nutricionistaName={nutricionistaName}
          personalMode={personalMode} demoMode={!!demoPlan} refreshKey={savedTick} />
      )}

      {parseFloat(kcalTarget) > 0 && targetsEval.signals.length > 0 && (
        <div className="card p-5 space-y-3">
          <div>
            <p className="font-semibold text-sm">Revisión del objetivo del plan</p>
            <p className="text-xs text-muted">Señales sobre las kcal y los macros que hay ahora en el formulario, con los datos actuales del cliente.</p>
          </div>
          <PlanSignalList signals={targetsEval.signals} showInfo />
          {targetsEval.blocked && targetsAreNew && <p className="text-xs font-semibold text-warn" role="alert">Este objetivo no se puede guardar hasta corregirlo.</p>}
          {!targetsEval.blocked && targetsEval.needsSpecificProfessionalEvaluation && targetsAreNew && (
            <ProfessionalEvaluation checked={evaluatedPrint === targetsPrint} onChange={c => setEvaluatedPrint(c ? targetsPrint : null)} reason={evaluationReason} onReasonChange={setEvaluationReason} />
          )}
          {!targetsEval.blocked && !targetsEval.needsSpecificProfessionalEvaluation && targetsEval.needsProfessionalReview && targetsAreNew && (
            <ProfessionalConfirmation checked={confirmedPrint === targetsPrint} onChange={c => setConfirmedPrint(c ? targetsPrint : null)} />
          )}
        </div>
      )}

      <div className="sticky bottom-0 z-10 py-3 bg-bg/90 backdrop-blur-sm border-t border-border/60 flex items-center gap-2 flex-wrap">
        {pendingChanges.length > 0 && (
          <div className="w-full space-y-1.5">
            <p className="text-xs text-muted">Quedará en el historial: {pendingChanges.map(formatPlanChange).join(' · ')}</p>
            <input value={changeReason} onChange={e => setChangeReason(e.target.value)} maxLength={200}
              placeholder="Motivo del cambio (opcional): p. ej. peso estancado 2 semanas" aria-label="Motivo del cambio"
              className="w-full px-3 py-2 bg-bg border border-border rounded-xl text-sm outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent" />
          </div>
        )}
        <Button onClick={handleSave} loading={saving}>Guardar plan</Button>
        <ActionMenu label="Más acciones" items={[
          { label: 'Duplicar plan', icon: <Copy className="w-4 h-4 text-muted" />, onClick: handleDuplicatePlan,
            title: 'Guarda esta estructura como plantilla para una nueva fase (ej. otro objetivo de kcal) sin volver a montarla desde cero' },
          { label: 'Descargar PDF', icon: <Download className="w-4 h-4 text-muted" />, onClick: handlePrint },
          { label: 'Enviar por WhatsApp', icon: <Send className="w-4 h-4 text-muted" />, onClick: () => {
            const url = `${window.location.origin}/?c=${client.token}`
            const message = `Hola ${client.name} 👋\n\nAquí tienes tu plan de dieta actualizado, ábrelo directamente desde este enlace:\n${url}`
            window.open(buildWAUrl(client.phone, message), '_blank')
          } },
          { label: 'Guardar como plantilla…', icon: <BookmarkPlus className="w-4 h-4 text-muted" />, onClick: () => setTemplateFormOpen(true) },
        ]} />
      </div>

      <BarcodeScanner open={!!scanningFor} onClose={() => setScanningFor(null)} onFound={handleScanned} />
      <Modal open={!!createFoodFor} onClose={() => !savingNewFood && setCreateFoodFor(null)} title="Nuevo alimento propio" maxWidth="max-w-xl">
        {createFoodFor && (
          <FoodForm draft={createFoodFor.draft} onChange={draft => setCreateFoodFor({ ...createFoodFor, draft })} existing={foods}
            saving={savingNewFood} submitLabel="Guardar y usar" onSubmit={saveNewFood} onCancel={() => setCreateFoodFor(null)} />
        )}
      </Modal>
      <FitPlanModal open={fitPreview != null} onClose={() => setFitPreview(null)} fit={fitPreview} targets={fitTargets}
        scopeLabel={fitScopeLabel} sharedNote={fitSharedNote} onApply={applyFit} />
      <MenuProposalModal open={menuProposalOpen} onClose={() => setMenuProposalOpen(false)} recipes={recipes}
        targetKcal={parseFloat(kcalTarget) || 0} targetProteinG={parseFloat(proteinG) || 0} allergies={client.allergies} dislikes={client.foodDislikes ?? ''}
        hasMeals={meals.some(m => m.dayOfWeek === (selectedDay === 'all' ? null : selectedDay))} hasAnyMeals={meals.length > 0}
        onApply={applyMenuProposal} onApplyWeek={applyWeekProposal} />
      <ImportDietPlanModal open={importOpen} onClose={() => setImportOpen(false)} foods={foods}
        onImport={imported => setMeals(prev => [...prev, ...imported])} />
    </div>
  )
}
