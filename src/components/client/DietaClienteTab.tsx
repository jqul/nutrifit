import { useState, useEffect, useSyncExternalStore } from 'react'
import { supabase } from '../../lib/supabase'
import { DietMealRow, DietMealItemRow, DietSupplementRow, RecipeRow } from '../../lib/supabase-types'
import { dietPlanFromRows, foodFromRow } from '../../lib/mappers'
import { DietPlan, DietMeal, ClientData, Food, DietMealItem } from '../../types'
import { printDietPlan } from '../../lib/printPlan'
import { ShoppingItem, groupShoppingItemsByAisle } from '../../lib/shoppingList'
import {
  EMPTY_RECIPE_SHOPPING, RecipeShopping, loadRecipeShopping, pickedRecipes, recipeShoppingList, saveRecipeShopping, setRecipeServings, toggleRecipeItem,
} from '../../lib/recipeShopping'
import { DEFAULT_WEEK_SHOPPING, MAX_DAYS, MAX_PEOPLE, WeekShoppingOptions, loadWeekShopping, saveWeekShopping, weekShoppingList } from '../../lib/weekShopping'
import { Stepper } from './Stepper'
import { WeekPrefsCard } from './WeekPrefsCard'
import { convertQuantity, MacroKey } from '../../lib/foodConversion'
import { SubstituteItem, suggestSubstitutes, substituteGrams } from '../../lib/exchangeGroups'
import { detectAllergenConflict } from '../../lib/allergens'
import { ALLERGY_HIDDEN_NOTICE } from '../../lib/allergyCoverage'
import { AllergyNotice } from '../shared/AllergyNotice'
import { todayDayOfWeek, toLocalISODate } from '../../lib/date'
import { groupMealsByOption, loadOptionChoices, saveOptionChoice, loadDayType, saveDayType, resolveTodaysMeals } from '../../lib/planMeals'
import { subscribeMealLogs, getMealLogsSnapshot, mealLogsOf, isMealDone, countMealsDone, macroEnergySplit } from '../../lib/mealProgress'
import { buildWAUrl } from '../../lib/whatsapp'
import { AdviceCard } from './AdviceCard'
import { ExtrasHoyCard } from './ExtrasHoyCard'
import { DayBalanceBar } from '../shared/DayBalanceBar'
import { balanceOfDay, balanceStatus, mealMacros } from '../../lib/dayBalance'
import { scannedExtrasOf } from '../../lib/scannedLogs'
import { ScannedFoodSheet } from './ScannedFoodSheet'
import { ExtrasQuickLogSheet } from './ExtrasQuickLogSheet'
import { BottomSheet } from '../shared/BottomSheet'
import { RecipeBookSheet } from './RecipeBookSheet'
import { ServingsStepper } from './ServingsStepper'
import { dislikeMatch } from '../../lib/foodDislikes'
import { DayView, readDayView, remainingHeadline, saveDayView } from '../../lib/dayView'
import { BarcodeScanner } from '../shared/BarcodeScanner'
import { ScannedFood } from '../../lib/openFoodFacts'
import { DEFAULT_EATING_OUT_GUIDES, DefaultEatingOutGuide } from '../../lib/eatingOutGuides'
import { eatingOutGuideFromRow } from '../../lib/mappers'
import { DEMO_EATING_OUT_GUIDES } from '../../lib/demo-data'
import {
  Utensils, ShoppingCart, Check, Download, Repeat, CalendarDays, ChevronDown, ChevronUp, Layers, Flame, Moon,
  Barcode, MessageCircle, ChefHat, BookOpen, UtensilsCrossed, ListPlus, Trash2,
} from 'lucide-react'

const MACRO_LABELS: Record<MacroKey, string> = { kcal: 'kcal', proteinG: 'proteína', carbsG: 'carbohidratos', fatG: 'grasas' }
const DAY_LABELS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']

export function DietaClienteTab({ client, demoMode, demoPlan, demoRecipes, personalMode }: {
  client: ClientData; demoMode?: boolean; demoPlan?: DietPlan; demoRecipes?: RecipeRow[]
  // true cuando quien ve esto es su propio nutricionista (modo personal,
  // ver PersonalModeShell) — cambia solo los textos que mencionan "tu
  // nutricionista" en tercera persona, que sonarían raros siendo la misma persona.
  personalMode?: boolean
}) {
  const clientId = client.id
  // El nutricionista puede ocultar kcal y macros a este cliente: ve el plan, pero ninguna cifra.
  const hideNumbers = client.hideNumbers === true
  const [plan, setPlan] = useState<DietPlan | null>(demoPlan ?? null)
  const [loading, setLoading] = useState(!demoPlan)
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const [foods, setFoods] = useState<Food[]>([])
  const [recipes, setRecipes] = useState<RecipeRow[]>([])
  const [selectedDay, setSelectedDay] = useState<number>(todayDayOfWeek())
  const [showWeekSummary, setShowWeekSummary] = useState(false)
  // Pauta flexible por opciones: qué opción eligió el cliente para cada
  // optionGroup. Es puramente informativo del lado del cliente — se guarda
  // en localStorage (no en la BD) para que sobreviva a recargar la página,
  // igual de "local" que el sistema de intercambios de alimentos.
  const [optionChoices, setOptionChoices] = useState<Record<string, string>>({})
  // Carb cycling: qué tipo de día es hoy para el cliente — día de
  // entrenamiento (ON) o de descanso (OFF). Igual de local/informativo que
  // optionChoices: se guarda en localStorage, no en la BD.
  const [dayType, setDayType] = useState<'on' | 'off'>('on')
  // Comidas de hoy ya marcadas como hechas: las marca Hoy y las publica en mealProgress.
  const mealLogsSnap = useSyncExternalStore(subscribeMealLogs, getMealLogsSnapshot)
  const logsToday = mealLogsOf(mealLogsSnap, clientId)
  const [scannerOpen, setScannerOpen] = useState(false)
  const [dayView, setDayView] = useState<DayView>(readDayView)
  const [scannedFood, setScannedFood] = useState<ScannedFood | null>(null)
  const [addingFoods, setAddingFoods] = useState(false)
  const [viewingRecipe, setViewingRecipe] = useState<RecipeRow | null>(null)
  // Libro de recetas: las que el nutricionista ha marcado como visibles, estén o no en el plan.
  const [bookRecipes, setBookRecipes] = useState<RecipeRow[]>([])
  const [bookOpen, setBookOpen] = useState(false)
  // Recetas del libro que el cliente ha puesto en su compra. En la demo no se guarda nada.
  const [recipeShopping, setRecipeShopping] = useState<RecipeShopping>(EMPTY_RECIPE_SHOPPING)
  useEffect(() => { setRecipeShopping(demoMode ? EMPTY_RECIPE_SHOPPING : loadRecipeShopping(clientId)) }, [clientId, demoMode])
  const changeRecipeShopping = (next: RecipeShopping) => {
    setRecipeShopping(next)
    if (!demoMode) saveRecipeShopping(clientId, next)
  }
  // Para cuántos días y personas es la lista del plan. Se guarda en el dispositivo, como la compra de recetas.
  const [weekShopping, setWeekShopping] = useState<WeekShoppingOptions>(DEFAULT_WEEK_SHOPPING)
  useEffect(() => { setWeekShopping(demoMode ? DEFAULT_WEEK_SHOPPING : loadWeekShopping(clientId)) }, [clientId, demoMode])
  const changeWeekShopping = (next: WeekShoppingOptions) => {
    setWeekShopping(next)
    if (!demoMode) saveWeekShopping(clientId, next)
  }
  const changeServings = (recipeId: string, servings: number) => changeRecipeShopping(setRecipeServings(recipeShopping, recipeId, servings, bookRecipes))
  // "¿Vas a comer fuera?" — null = eligiendo tipo de restaurante, id = viendo
  // sus pautas. Puramente informativo, no depende del plan ni se guarda.
  const [eatingOutOpen, setEatingOutOpen] = useState(false)
  const [eatingOutGuideId, setEatingOutGuideId] = useState<string | null>(null)
  // Guías propias del nutricionista si las ha creado (EatingOutGuidesManager),
  // si no, el contenido genérico por defecto (eatingOutGuides.ts).
  const [eatingOutGuides, setEatingOutGuides] = useState<DefaultEatingOutGuide[]>(DEFAULT_EATING_OUT_GUIDES)

  useEffect(() => {
    if (demoMode) { setEatingOutGuides(DEMO_EATING_OUT_GUIDES.length > 0 ? DEMO_EATING_OUT_GUIDES.map(eatingOutGuideFromRow) : DEFAULT_EATING_OUT_GUIDES); return }
    supabase.from('eating_out_guides').select('*').eq('nutricionista_id', client.nutricionistaId).order('sort_order').order('created_at')
      .then(({ data }) => setEatingOutGuides(data && data.length > 0 ? data.map(eatingOutGuideFromRow) : DEFAULT_EATING_OUT_GUIDES))
  }, [client.nutricionistaId, demoMode])

  const toggleChecked = (key: string) => setChecked(prev => {
    const next = new Set(prev)
    next.has(key) ? next.delete(key) : next.add(key)
    return next
  })

  useEffect(() => {
    setOptionChoices(plan ? loadOptionChoices(plan.id) : {})
  }, [plan?.id])

  const chooseOption = (groupId: string, mealId: string) => {
    if (!plan) return
    setOptionChoices(saveOptionChoice(plan.id, groupId, mealId))
  }

  useEffect(() => {
    if (plan) setDayType(loadDayType(plan.id))
  }, [plan?.id])

  const chooseDayType = (v: 'on' | 'off') => {
    setDayType(v)
    if (plan) saveDayType(plan.id, v)
  }

  useEffect(() => {
    if (demoMode) { setBookRecipes((demoRecipes || []).filter(r => r.in_recipe_book)); return }
    supabase.from('recipes').select('*').eq('in_recipe_book', true).order('name').then(({ data }) => setBookRecipes(data || []))
  }, [demoMode, demoRecipes])

  useEffect(() => {
    supabase.from('foods').select('*').order('name').then(({ data }) => setFoods((data || []).map(foodFromRow)))
  }, [])

  // Recetas (foto + pasos de preparación) de los platos del plan — solo
  // las realmente usadas (identificadas por recipeId en los ítems), igual
  // que el recetario dinámico del lado del nutricionista.
  useEffect(() => {
    if (!plan) { setRecipes([]); return }
    const recipeIds = Array.from(new Set(plan.meals.flatMap(m => m.items).map(i => i.recipeId).filter((id): id is string => !!id)))
    if (recipeIds.length === 0) { setRecipes([]); return }
    if (demoMode) { setRecipes((demoRecipes || []).filter(r => recipeIds.includes(r.id))); return }
    supabase.from('recipes').select('*').in('id', recipeIds).then(({ data }) => setRecipes(data || []))
  }, [plan, demoMode, demoRecipes])

  useEffect(() => {
    if (demoPlan) return
    ;(async () => {
      setLoading(true)
      const { data: planRow } = await supabase.from('diet_plans').select('*').eq('client_id', clientId).eq('is_active', true).maybeSingle()
      if (!planRow) { setPlan(null); setLoading(false); return }
      const [{ data: mealRows }, { data: supRows }] = await Promise.all([
        supabase.from('diet_meals').select('*').eq('plan_id', planRow.id).order('sort_order'),
        supabase.from('diet_supplements').select('*').eq('plan_id', planRow.id),
      ])
      let itemRows: DietMealItemRow[] = []
      if (mealRows?.length) {
        const { data } = await supabase.from('diet_meal_items').select('*').in('meal_id', mealRows.map((m: DietMealRow) => m.id)).order('sort_order')
        itemRows = data || []
      }
      setPlan(dietPlanFromRows(planRow, mealRows || [], itemRows, (supRows || []) as DietSupplementRow[]))
      setLoading(false)
    })()
  }, [clientId, demoPlan])

  if (loading) return null

  if (!plan) return (
    <div className="flex flex-col items-center justify-center py-24 px-6 text-center text-muted">
      <Utensils className="w-12 h-12 mx-auto mb-4 opacity-20" />
      <p className="font-serif text-xl font-bold mb-2">Sin plan de dieta</p>
      <p className="text-sm">{personalMode ? 'Todavía no has creado tu plan — ve a "Editar plan" para montarlo.' : 'Tu nutricionista aún no ha creado tu plan. ¡Pronto lo tendrás!'}</p>
    </div>
  )

  const visibleSupplements = plan.supplements.filter(s => s.visibleToClient)
  const usesWeeklyMenu = plan.meals.some(m => m.dayOfWeek != null)
  const usesCarbCycling = plan.meals.some(m => m.dayType != null)
  const matchesDayType = (m: DietMeal) => m.dayType == null || m.dayType === dayType
  const visibleMeals = (!usesWeeklyMenu ? plan.meals : plan.meals.filter(m => m.dayOfWeek === selectedDay || m.dayOfWeek == null))
    .filter(matchesDayType)
  const viewingToday = !usesWeeklyMenu || selectedDay === todayDayOfWeek()
  const todaysMeals = resolveTodaysMeals(plan.meals, todayDayOfWeek(), dayType, optionChoices)
  const mealsDoneToday = countMealsDone(todaysMeals.map(m => m.name), logsToday)
  const split = macroEnergySplit(plan.proteinG, plan.carbsG, plan.fatG)
  // Lo que lleva hoy: comidas del plan hechas (con las cantidades del plan) + lo escaneado fuera del plan.
  const balance = balanceOfDay(toLocalISODate(new Date()), todaysMeals.filter(m => isMealDone(m.name, logsToday)).map(mealMacros),
    scannedExtrasOf(logsToday), plan.kcalTarget)

  return (
    <div className="px-4 py-6 space-y-5 max-w-xl mx-auto pb-24">
      <BarcodeScanner open={scannerOpen} onClose={() => setScannerOpen(false)} onFound={food => { setScannerOpen(false); setScannedFood(food) }} />

      {eatingOutOpen && (() => {
        const selectedGuide = eatingOutGuideId ? eatingOutGuides.find(g => g.id === eatingOutGuideId) : null
        return (
          <BottomSheet open onClose={() => setEatingOutOpen(false)}
            title={selectedGuide ? selectedGuide.label : '¿Dónde vas a comer?'}>
            {!selectedGuide ? (
              <div className="grid grid-cols-2 gap-2">
                {eatingOutGuides.map(g => (
                  <button key={g.id} onClick={() => setEatingOutGuideId(g.id)}
                    className="flex flex-col items-center gap-1.5 bg-bg-alt hover:bg-accent/10 rounded-xl py-4 px-2 text-center transition-colors">
                    <span className="text-2xl">{g.emoji}</span>
                    <span className="text-xs font-semibold">{g.label}</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="space-y-3">
                <button onClick={() => setEatingOutGuideId(null)} className="text-xs font-bold text-accent">← Elegir otro tipo</button>
                <ul className="space-y-2.5">
                  {selectedGuide.tips.map((tip, i) => (
                    <li key={i} className="flex gap-2 text-sm leading-relaxed">
                      <span className="text-accent font-bold flex-shrink-0">{i + 1}.</span>
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-muted italic">Pautas generales — no sustituyen a lo que te haya indicado {personalMode ? 'en tu plan' : 'tu nutricionista'} para tu caso concreto.</p>
              </div>
            )}
          </BottomSheet>
        )
      })()}
      {scannedFood && (
        <ScannedFoodSheet food={scannedFood} clientId={clientId} demoMode={demoMode} dayKcal={balance.total.kcal} kcalTarget={plan.kcalTarget}
          onClose={() => setScannedFood(null)} onScanAnother={() => { setScannedFood(null); setScannerOpen(true) }} />
      )}
      {addingFoods && (
        <ExtrasQuickLogSheet clientId={clientId} foods={foods} demoMode={demoMode} dayKcal={balance.total.kcal} kcalTarget={plan.kcalTarget}
          onClose={() => setAddingFoods(false)} />
      )}
      {/* Al principio de la dieta: la comprobación de alérgenos es orientativa y no sustituye leer la etiqueta. */}
      <AllergyNotice allergies={client.allergies} audience="client" />
      <div className="card p-5">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            {hideNumbers ? (
              <p className="font-serif font-bold text-2xl leading-none">Tu plan de hoy</p>
            ) : (<>
              <p className="text-xs text-muted">Tu objetivo diario</p>
              <p className="font-serif font-bold text-4xl leading-none mt-1">{plan.kcalTarget}<span className="font-sans text-base font-medium text-muted ml-1">kcal</span></p>
            </>)}
          </div>
          {todaysMeals.length > 0 && (
            <div className="text-right flex-shrink-0">
              <p className="font-serif font-bold text-2xl leading-none">{mealsDoneToday}/{todaysMeals.length}</p>
              <p className="text-xs text-muted mt-1">comidas hechas hoy</p>
            </div>
          )}
        </div>
        {!hideNumbers && split && (
          <div className="flex h-2 rounded-full overflow-hidden mt-4 bg-bg-alt" role="img"
            aria-label={`Reparto de energía: ${split.proteinPct}% proteína, ${split.carbsPct}% carbohidratos, ${split.fatPct}% grasas`}>
            <div className="bg-protein" style={{ width: `${split.proteinPct}%` }} />
            <div className="bg-notice" style={{ width: `${split.carbsPct}%` }} />
            <div className="bg-fat" style={{ width: `${split.fatPct}%` }} />
          </div>
        )}
        {!hideNumbers && balance.total.kcal > 0 && (
          <div className="mt-4 pt-4 border-t border-border space-y-2" aria-live="polite">
            <div className="flex items-baseline justify-between gap-3">
              {dayView === 'remaining' && plan.kcalTarget > 0
                ? <p className="text-sm"><span className="font-semibold">{remainingHeadline(balance.total.kcal, plan.kcalTarget)}</span>
                    <span className="text-muted"> de {plan.kcalTarget}</span></p>
                : <p className="text-sm"><span className="font-semibold">Hoy llevas {balance.total.kcal} kcal</span>
                    <span className="text-muted"> de {plan.kcalTarget}{balance.pctOfTarget != null ? ` (${balance.pctOfTarget}%)` : ''}</span></p>}
              {plan.kcalTarget > 0 && (
                <button type="button" onClick={() => { const next: DayView = dayView === 'remaining' ? 'consumed' : 'remaining'; setDayView(next); saveDayView(next) }}
                  className="flex-shrink-0 px-2.5 py-1 rounded-full bg-bg-alt text-xs font-semibold text-muted hover:text-ink transition-colors"
                  aria-label={dayView === 'remaining' ? 'Ver lo que llevo' : 'Ver lo que me queda'}>
                  {dayView === 'remaining' ? 'Llevo' : 'Me quedan'}
                </button>
              )}
            </div>
            <DayBalanceBar planKcal={balance.plan.kcal} extrasKcal={balance.extras.kcal} targetKcal={plan.kcalTarget} />
            {plan.kcalTarget > 0 && (() => {
              const status = balanceStatus(balance.total.kcal, plan.kcalTarget)
              return <p className={`text-xs font-semibold ${status.tone === 'ok' ? 'text-ok' : status.tone === 'high' ? 'text-notice' : 'text-muted'}`}>{status.text}</p>
            })()}
            <p className="text-xs text-muted">
              <span className="inline-block w-2 h-2 rounded-full bg-ok mr-1" />Plan {balance.plan.kcal}
              <span className="inline-block w-2 h-2 rounded-full bg-notice ml-3 mr-1" />Extras {balance.extras.kcal}
              <span className="ml-3">P {Math.round(balance.total.proteinG)}/{plan.proteinG} · C {Math.round(balance.total.carbsG)}/{plan.carbsG} · G {Math.round(balance.total.fatG)}/{plan.fatG} g</span>
            </p>
          </div>
        )}
        {!hideNumbers && (
          <div className="grid grid-cols-4 gap-2 mt-3">
            <MacroStat dot="bg-protein" label="Proteína" value={plan.proteinG} />
            <MacroStat dot="bg-notice" label="Carbos" value={plan.carbsG} />
            <MacroStat dot="bg-fat" label="Grasas" value={plan.fatG} />
            <MacroStat dot="bg-ok" label="Fibra" value={plan.fiberG} />
          </div>
        )}
      </div>

      {!hideNumbers && (
        <div className="grid grid-cols-2 gap-2">
          <ToolButton icon={<Barcode className="w-4 h-4" />} label="Escanear producto" onClick={() => setScannerOpen(true)} />
          <ToolButton icon={<ListPlus className="w-4 h-4" />} label="Añadir varios alimentos" onClick={() => setAddingFoods(true)} />
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <ToolButton icon={<UtensilsCrossed className="w-4 h-4" />} label="¿Vas a comer fuera?" onClick={() => { setEatingOutOpen(true); setEatingOutGuideId(null) }} />
        <ToolButton icon={<Download className="w-4 h-4" />} label="Descargar PDF" onClick={() => printDietPlan(client, plan)} />
      </div>

      {bookRecipes.length > 0 && (
        <ToolButton icon={<BookOpen className="w-4 h-4" />} label={`Libro de recetas (${bookRecipes.length})`} onClick={() => setBookOpen(true)} />
      )}
      <RecipeBookSheet open={bookOpen} onClose={() => setBookOpen(false)} recipes={bookRecipes} hideNumbers={hideNumbers} allergies={client.allergies}
        picks={recipeShopping.picks} onServings={changeServings}
        onSeeCart={() => {
          setBookOpen(false)
          // Tras cerrar la hoja: mientras está abierta, el fondo tiene el desplazamiento bloqueado.
          setTimeout(() => document.getElementById('compra-recetas')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
        }} />

      {!hideNumbers && <ExtrasHoyCard logs={logsToday} clientId={clientId} demoMode={demoMode} kcalTarget={plan.kcalTarget} personalMode={personalMode} />}

      {plan.advice && <AdviceCard advice={plan.advice} personalMode={personalMode} />}

      {usesCarbCycling && (
        <div className="card p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-muted mb-2.5">¿Hoy es día de entrenamiento?</p>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => chooseDayType('on')}
              className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                dayType === 'on' ? 'bg-accent text-white' : 'bg-bg-alt text-muted hover:text-ink'
              }`}>
              <Flame className="w-4 h-4" /> Sí, entreno
            </button>
            <button onClick={() => chooseDayType('off')}
              className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                dayType === 'off' ? 'bg-accent text-white' : 'bg-bg-alt text-muted hover:text-ink'
              }`}>
              <Moon className="w-4 h-4" /> No, descanso
            </button>
          </div>
        </div>
      )}

      {usesWeeklyMenu && (
        <div className="card p-4">
          <button onClick={() => setShowWeekSummary(v => !v)} className="w-full flex items-center justify-between">
            <span className="font-semibold text-sm flex items-center gap-1.5"><CalendarDays className="w-3.5 h-3.5" /> Cuadrante semanal</span>
            {showWeekSummary ? <ChevronUp className="w-4 h-4 text-muted" /> : <ChevronDown className="w-4 h-4 text-muted" />}
          </button>
          {showWeekSummary && (
            <div className="mt-3 pt-3 border-t border-border space-y-2.5">
              {DAY_LABELS.map((label, day) => {
                const dayMeals = plan.meals.filter(m => (m.dayOfWeek === day || m.dayOfWeek == null) && matchesDayType(m))
                const dayGroups = groupMealsByOption(dayMeals)
                return (
                  <button key={day} onClick={() => { setSelectedDay(day); setShowWeekSummary(false) }}
                    className={`w-full text-left rounded-xl px-3 py-2 transition-colors ${day === selectedDay ? 'bg-accent/10 border border-accent/30' : 'bg-bg-alt hover:bg-bg-alt/70'}`}>
                    <p className="text-xs font-bold uppercase tracking-wider text-muted mb-1">{label}{day === todayDayOfWeek() ? ' · Hoy' : ''}</p>
                    {dayGroups.length === 0 ? (
                      <p className="text-xs text-muted">Sin comidas</p>
                    ) : (
                      <div className="space-y-0.5">
                        {dayGroups.map(g => (
                          <p key={g[0].optionGroup || g[0].id} className="text-xs flex justify-between gap-2">
                            <span className="truncate">
                              {g.length > 1
                                ? `${g.length} opciones: ${g.map(m => m.name).filter(Boolean).join(' · ')}`
                                : `${g[0].name}${g[0].items.length > 0 ? `: ${g[0].items.map(i => i.foodName).filter(Boolean).join(', ')}` : ''}`}
                            </span>
                            {!hideNumbers && g.length === 1 && g[0].kcalTarget != null && <span className="text-muted flex-shrink-0">{g[0].kcalTarget} kcal</span>}
                          </p>
                        ))}
                      </div>
                    )}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}

      {usesWeeklyMenu && (
        <div className="flex gap-1 overflow-x-auto pb-1">
          {DAY_LABELS.map((label, day) => (
            <button key={day} onClick={() => setSelectedDay(day)}
              className={`flex-shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                selectedDay === day ? 'bg-ink text-white' : 'bg-bg-alt text-muted hover:text-ink'
              }`}>
              {label}{day === todayDayOfWeek() ? ' · Hoy' : ''}
            </button>
          ))}
        </div>
      )}

      <div className="space-y-3">
        {visibleMeals.length === 0 && (
          <p className="text-sm text-muted text-center py-4">Sin comidas para {DAY_LABELS[selectedDay]}.</p>
        )}
        {groupMealsByOption(visibleMeals).map(group => {
          const groupId = group[0].optionGroup
          const isGroup = group.length > 1 && !!groupId
          const chosenId = isGroup && groupId && optionChoices[groupId] && group.some(m => m.id === optionChoices[groupId])
            ? optionChoices[groupId] : group[0].id
          const meal = group.find(m => m.id === chosenId) || group[0]
          const done = viewingToday && isMealDone(meal.name, logsToday)
          const mealRecipes = Array.from(new Set(meal.items.map(i => i.recipeId).filter((id): id is string => !!id)))
            .map(id => recipes.find(r => r.id === id)).filter((r): r is RecipeRow => !!r)
          const coverRecipe = mealRecipes.find(r => r.photo_url)
          return (
            <div key={groupId || meal.id} className={`card p-4 ${done ? 'ring-1 ring-ok/40' : ''}`}>
              {isGroup && groupId && (
                <div className="flex items-center gap-1.5 mb-3 flex-wrap">
                  <Layers className="w-3.5 h-3.5 text-accent flex-shrink-0" />
                  <div className="flex gap-1 flex-wrap">
                    {group.map((m, i) => (
                      <button key={m.id} onClick={() => chooseOption(groupId, m.id)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                          m.id === chosenId ? 'bg-accent text-white' : 'bg-bg-alt text-muted hover:text-ink'
                        }`}>
                        {m.optionLabel || `Opción ${String.fromCharCode(65 + i)}`}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="flex items-start gap-3 mb-2">
                {coverRecipe && (
                  <button onClick={() => setViewingRecipe(coverRecipe)} aria-label={`Ver receta: ${coverRecipe.name}`} className="flex-shrink-0">
                    <img src={coverRecipe.photo_url!} alt="" className="w-14 h-14 rounded-xl object-cover" />
                  </button>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-sm">{meal.name}</p>
                    <div className="flex items-center gap-2 text-xs text-muted flex-shrink-0">
                      {meal.time && <span>{meal.time}</span>}
                      {!hideNumbers && meal.kcalTarget != null && <span>{meal.kcalTarget} kcal</span>}
                    </div>
                  </div>
                  {done && (
                    <p className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-ok"><Check className="w-3.5 h-3.5" /> Hecha hoy</p>
                  )}
                  {mealRecipes.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {mealRecipes.map(r => (
                        <button key={r.id} onClick={() => setViewingRecipe(r)}
                          className="flex items-center gap-1 px-2 py-1 bg-accent/10 text-accent rounded-lg text-xs font-semibold">
                          <BookOpen className="w-3 h-3" /> Ver receta{mealRecipes.length > 1 ? `: ${r.name}` : ''}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              {!hideNumbers && meal.items.length > 0 && <MealMacroPills items={meal.items} />}
              {meal.items.length > 0 && (
                <ul className="space-y-1 mt-2">
                  {meal.items.map(item => (
                    <MealItemRow key={item.id} item={item} foods={foods} allergies={client.allergies} dislikes={client.foodDislikes} demoMode={demoMode} personalMode={personalMode} hideNumbers={hideNumbers} />
                  ))}
                </ul>
              )}
            </div>
          )
        })}
      </div>

      {visibleSupplements.length > 0 && (
        <div className="card p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-muted mb-2">Suplementación</p>
          <ul className="space-y-1.5">
            {visibleSupplements.map(s => (
              <li key={s.id} className="text-sm flex justify-between">
                <span className="font-medium">{s.name}</span>
                <span className="text-muted">{s.dose} · {s.timing}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <WeekPrefsCard clientId={clientId} demoMode={demoMode} personalMode={personalMode} />

      <ShoppingList items={weekShoppingList(plan.meals, { ...weekShopping, startDay: todayDayOfWeek(), dayType, optionChoices })} foods={foods} checked={checked} onToggle={toggleChecked} hideNumbers={hideNumbers}
        title="Lista de la compra" hint={`Lo que lleva tu plan ${weekShopping.days === 1 ? 'hoy' : `los próximos ${weekShopping.days} días, empezando hoy`}${weekShopping.people > 1 ? `, para ${weekShopping.people} personas` : ''}. Márcalo según lo vayas comprando.`}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mb-4 pb-4 border-b border-border/60">
          <Stepper value={weekShopping.days} max={MAX_DAYS} singular="día" plural="días" label="Días de compra"
            onChange={n => changeWeekShopping({ ...weekShopping, days: n })} />
          <Stepper value={weekShopping.people} max={MAX_PEOPLE} singular="persona" plural="personas" label="Personas"
            onChange={n => changeWeekShopping({ ...weekShopping, people: n })} />
        </div>
      </ShoppingList>

      <ShoppingList items={recipeShoppingList(recipeShopping.picks, bookRecipes)} foods={foods} checked={new Set(recipeShopping.checked)} hideNumbers={hideNumbers}
        onToggle={key => changeRecipeShopping(toggleRecipeItem(recipeShopping, key))}
        id="compra-recetas" title="Compra de tus recetas" hint="De las recetas que has añadido desde el libro. Va aparte de la lista de tu plan.">
        <ul className="space-y-2 mb-4 pb-4 border-b border-border/60">
          {pickedRecipes(recipeShopping.picks, bookRecipes).map(({ recipe, servings }) => (
            <li key={recipe.id} className="flex items-center gap-2">
              <span className="text-sm font-semibold flex-1 min-w-0">{recipe.name}</span>
              <ServingsStepper value={servings} onChange={n => changeServings(recipe.id, n)} label={recipe.name} />
              <button onClick={() => changeServings(recipe.id, 0)} aria-label={`Quitar ${recipe.name} de la compra`}
                className="w-9 h-9 flex items-center justify-center rounded-lg text-muted hover:text-warn flex-shrink-0"><Trash2 className="w-4 h-4" /></button>
            </li>
          ))}
        </ul>
      </ShoppingList>

      {viewingRecipe && (
        <BottomSheet open onClose={() => setViewingRecipe(null)} title={viewingRecipe.name}>
          <div className="space-y-3">
            {viewingRecipe.photo_url && (
              <img src={viewingRecipe.photo_url} alt={viewingRecipe.name} className="w-full aspect-video object-cover rounded-xl" />
            )}
            {viewingRecipe.steps ? (
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-muted mb-1.5 flex items-center gap-1.5">
                  <ChefHat className="w-3.5 h-3.5" /> Preparación
                </p>
                <p className="text-sm whitespace-pre-line leading-relaxed">{viewingRecipe.steps}</p>
              </div>
            ) : (
              <p className="text-sm text-muted">{personalMode ? 'Todavía no has añadido los pasos de preparación de esta receta.' : 'Tu nutricionista todavía no ha añadido los pasos de preparación de esta receta.'}</p>
            )}
          </div>
        </BottomSheet>
      )}
    </div>
  )
}

/** Fila de un ingrediente, con un botón opcional para ver alimentos
 * equivalentes ("sistema de intercambios") — puramente informativo: no
 * modifica el plan real, solo muestra por cuánto se podría cambiar
 * manteniendo el mismo macro. El cambio real solo lo hace el nutricionista. */
function MealItemRow({ item, foods, allergies, dislikes, demoMode, personalMode, hideNumbers }: { item: DietMealItem; foods: Food[]; allergies: string; dislikes?: string; demoMode?: boolean; personalMode?: boolean; hideNumbers?: boolean }) {
  const [open, setOpen] = useState(false)
  const canSubstitute = foods.length > 0

  return (
    <li>
      <div className="text-sm text-muted flex justify-between items-center gap-2">
        <span className="flex-1">{item.foodName}</span>
        <span>{item.quantity} {item.unit}</span>
        {canSubstitute && (
          <button onClick={() => setOpen(true)} title="¿Qué puedo comer en vez de esto?"
            className="p-1 flex-shrink-0 text-muted hover:text-accent">
            <Repeat className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
      {canSubstitute && <SubstituteSheet open={open} onClose={() => setOpen(false)} item={item} foods={foods} allergies={allergies} dislikes={dislikes} demoMode={demoMode} personalMode={personalMode} hideNumbers={hideNumbers} />}
    </li>
  )
}

/** "¿Qué puedo comer en vez de esto?" — hoja inferior con alternativas ya
 * calculadas en gramos reales, sin tener que escribir nada primero. Por defecto
 * solo salen alimentos del MISMO GRUPO (otra carne, otro cereal, otra fruta…)
 * con las mismas raciones; "Todos" abre cualquier alimento igualando un macro.
 * Nunca se sugiere nada que choque con las alergias del cliente. */
function SubstituteSheet({ open, onClose, item, foods, allergies, dislikes, demoMode, personalMode, hideNumbers }: {
  open: boolean; onClose: () => void; item: DietMealItem; foods: Food[]; allergies: string; dislikes?: string; demoMode?: boolean; personalMode?: boolean; hideNumbers?: boolean
}) {
  const [matchBy, setMatchBy] = useState<MacroKey>('proteinG')
  const [scope, setScope] = useState<'group' | 'all'>('group')
  const [query, setQuery] = useState('')

  const qty = parseFloat(item.quantity)
  const subItem: SubstituteItem = {
    foodName: item.foodName, grams: Number.isFinite(qty) ? convertQuantity(qty, item.unit, 'g') : null,
    kcal: item.kcal || 0, proteinG: item.proteinG || 0, carbsG: item.carbsG || 0, fatG: item.fatG || 0,
  }
  const view = suggestSubstitutes({ item: subItem, foods, scope, matchBy, allergies, dislikes, limit: 8 })

  // Con algo escrito se busca en todo el catálogo (menos lo que choca con las alergias).
  const q = query.trim().toLowerCase()
  const ranked = q === ''
    ? view.suggestions
    : foods.filter(f => f.name !== item.foodName && f.name.toLowerCase().includes(q) && !detectAllergenConflict(allergies, f.name) && !dislikeMatch(dislikes, f.name))
        .slice(0, 8).map(f => ({ food: f, grams: substituteGrams(f, subItem, view) }))

  return (
    <BottomSheet open={open} onClose={onClose} title={`En vez de ${item.foodName}...`}>
      <div className="space-y-3">
        {view.group && (
          <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label="Qué alimentos ver">
            {([['group', view.group.label], ['all', 'Todos']] as const).map(([id, label]) => (
              <button key={id} onClick={() => setScope(id)} aria-pressed={scope === id}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${scope === id ? 'bg-ink text-white' : 'bg-bg-alt text-muted hover:text-ink'}`}>
                {label}
              </button>
            ))}
          </div>
        )}
        {view.grouped && view.group ? (
          <p className="text-xs text-muted">
            Tu plato son <strong className="text-ink">{view.rations != null ? `${String(view.rations).replace('.', ',')} ${view.rations === 1 ? 'ración' : 'raciones'}` : 'una ración'}</strong> ({view.group.rationText.replace(/ \(.*\)$/, '')} cada una). Las cantidades de abajo dan lo mismo.
          </p>
        ) : hideNumbers ? (
          <p className="text-xs text-muted">Las cantidades de abajo dan una pauta parecida a tu plato.</p>
        ) : (
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">Igualar por</span>
            {(['proteinG', 'kcal', 'carbsG', 'fatG'] as MacroKey[]).map(k => (
              <button key={k} onClick={() => setMatchBy(k)}
                className={`px-2 py-1 rounded-md text-xs font-medium transition-colors ${
                  matchBy === k ? 'bg-ink text-white' : 'bg-bg-alt text-muted hover:text-ink'
                }`}>
                {MACRO_LABELS[k]}
              </button>
            ))}
          </div>
        )}
        <input value={query} onChange={e => setQuery(e.target.value)}
          placeholder="Buscar otro alimento..."
          className="w-full px-3 py-2 bg-bg border border-border rounded-xl text-sm outline-none focus:ring-2 focus:ring-accent/20" />
        <div className="space-y-1.5">
          {ranked.length === 0 ? (
            <p className="text-sm text-muted text-center py-4">Sin resultados.</p>
          ) : ranked.map(({ food: f, grams }) => (
            <div key={f.id} className="flex items-center justify-between gap-2 px-3 py-2.5 bg-bg-alt rounded-xl">
              <span className="text-sm font-medium">{f.name}</span>
              <span className="text-sm font-bold text-accent flex-shrink-0">{grams != null ? `≈ ${Math.round(grams * 10) / 10}g` : 'sin ese macro'}</span>
            </div>
          ))}
        </div>
        {view.hiddenByDislike > 0 && q === '' && (
          <p className="text-xs text-muted">Se han ocultado {view.hiddenByDislike} {view.hiddenByDislike === 1 ? 'alimento' : 'alimentos'} que has dicho que no te gustan.</p>
        )}
        {/* El filtrado por alergias no es una garantía: lo que sigue apareciendo no está verificado como seguro. */}
        {view.hiddenByAllergy > 0 && q === ''
          ? <p className="text-xs text-muted" role="note">{ALLERGY_HIDDEN_NOTICE}</p>
          : <AllergyNotice allergies={allergies} audience="client" compact />}
        <p className="text-xs text-muted pt-1">
          Solo orientativo — {personalMode ? 'piénsalo bien antes de cambiarlo' : 'coméntaselo a tu nutricionista antes de cambiarlo'}{demoMode ? ' (modo demo)' : ''}.
        </p>
      </div>
    </BottomSheet>
  )
}

function ShoppingList({ items, foods, checked, onToggle, hideNumbers, id, title, hint, children }: {
  items: ShoppingItem[]; foods: Food[]; checked: Set<string>; onToggle: (key: string) => void; hideNumbers?: boolean; id?: string; title: string; hint: string; children?: React.ReactNode
}) {
  if (items.length === 0) return null
  const aisles = groupShoppingItemsByAisle(items, foods)

  const shareText = () => {
    const lines = aisles.flatMap(a => [
      `${a.icon} ${a.label}`,
      ...a.items.map(i => `- ${i.foodName}${i.totalQty !== null ? ` (${i.totalQty}${i.unit ? ' ' + i.unit : ''})` : ''}`),
    ])
    return [`🛒 ${title}`, '', ...lines].join('\n')
  }

  return (
    <div id={id} className="card p-4 scroll-mt-20">
      <div className="flex items-center justify-between mb-1">
        <p className="text-xs font-bold uppercase tracking-wider text-muted flex items-center gap-1.5">
          <ShoppingCart className="w-3.5 h-3.5" /> {title}
        </p>
        <a href={buildWAUrl('', shareText())} target="_blank" rel="noreferrer"
          className="flex items-center gap-1 text-xs font-bold text-ok flex-shrink-0">
          <MessageCircle className="w-3.5 h-3.5" /> Compartir
        </a>
      </div>
      <p className="text-xs text-muted mb-3">{hint}</p>
      {children}
      <div className="space-y-4">
        {aisles.map(aisle => (
          <div key={aisle.label}>
            <p className="text-xs font-semibold text-muted mb-1.5">{aisle.icon} {aisle.label}</p>
            <ul className="space-y-1.5">
              {aisle.items.map(item => {
                const isChecked = checked.has(item.key)
                const qtyLabel = item.totalQty !== null ? `${item.totalQty}${item.unit ? ` ${item.unit}` : ''}` : item.parts.join(' + ')
                const fiberRounded = hideNumbers ? 0 : Math.round(item.fiberG * 10) / 10
                return (
                  <li key={item.key}>
                    <button onClick={() => onToggle(item.key)} className="w-full flex items-center gap-2.5 text-left py-1">
                      <span className={`w-4 h-4 rounded border flex items-center justify-center flex-shrink-0 ${
                        isChecked ? 'bg-accent border-accent' : 'border-border'
                      }`}>
                        {isChecked && <Check className="w-3 h-3 text-white" />}
                      </span>
                      <span className={`text-sm flex-1 ${isChecked ? 'line-through text-muted' : ''}`}>{item.foodName}</span>
                      {fiberRounded > 0 && (
                        <span className={`text-xs px-1.5 py-0.5 rounded-full flex-shrink-0 ${
                          isChecked ? 'text-muted' : fiberRounded >= 5 ? 'bg-ok/10 text-ok font-semibold' : 'bg-bg-alt text-muted'
                        }`} title="Fibra">
                          {fiberRounded}g fibra
                        </span>
                      )}
                      <span className="text-xs text-muted">{qtyLabel}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </div>
    </div>
  )
}

/** Pills de colores por macro — proteína en azul, carbohidratos en ámbar,
 * grasas en dorado, fibra en verde — para leer de un vistazo el perfil
 * nutricional de la comida sin tener que sumar cada ingrediente. */
function MealMacroPills({ items }: { items: DietMealItem[] }) {
  const totals = items.reduce((acc, i) => ({
    proteinG: acc.proteinG + (i.proteinG || 0), carbsG: acc.carbsG + (i.carbsG || 0),
    fatG: acc.fatG + (i.fatG || 0), fiberG: acc.fiberG + (i.fiberG || 0),
  }), { proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0 })
  const pills = [
    { label: 'Prot.', value: totals.proteinG, className: 'bg-protein/10 text-protein' },
    { label: 'Carbos', value: totals.carbsG, className: 'bg-notice/10 text-notice' },
    { label: 'Grasas', value: totals.fatG, className: 'bg-fat/10 text-fat' },
    { label: 'Fibra', value: totals.fiberG, className: 'bg-ok/10 text-ok' },
  ].filter(p => p.value > 0)
  if (pills.length === 0) return null
  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {pills.map(p => (
        <span key={p.label} className={`px-2 py-0.5 rounded-full text-xs font-semibold ${p.className}`}>
          {Math.round(p.value * 10) / 10}g {p.label}
        </span>
      ))}
    </div>
  )
}

function MacroStat({ dot, label, value }: { dot: string; label: string; value: number }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted flex items-center gap-1.5"><span className={`w-2 h-2 rounded-full flex-shrink-0 ${dot}`} /> <span className="truncate">{label}</span></p>
      <p className="font-serif font-bold text-lg leading-tight mt-0.5">{value}g</p>
    </div>
  )
}

function ToolButton({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick}
      className="flex flex-col items-center justify-center gap-1.5 px-2 py-3 bg-card border border-border/60 rounded-xl text-xs font-semibold text-accent text-center hover:bg-accent/10 transition-colors">
      {icon}
      <span>{label}</span>
    </button>
  )
}

