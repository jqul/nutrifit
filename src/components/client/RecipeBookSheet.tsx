import { useState } from 'react'
import { RecipeRow } from '../../lib/supabase-types'
import { MEAL_TYPES, MealType, filterRecipes, mealTypeLabel, safeVideoUrl } from '../../lib/recipeMeta'
import { sumItemMacros, EditableItem } from '../trainer/client-panel/plan-dieta/planModel'
import { ALLERGEN_LABELS, allergenTagConflicts } from '../../lib/allergens'
import { BottomSheet } from '../shared/BottomSheet'
import { AllergyNotice } from '../shared/AllergyNotice'
import { RecipePick, recipeServings } from '../../lib/recipeShopping'
import { ServingsStepper } from './ServingsStepper'
import { Check, ChefHat, Clock, PlayCircle, Search, ShoppingCart } from 'lucide-react'

/**
 * El libro de recetas del cliente: las que su nutricionista ha marcado como visibles (aunque no estén en su plan), con
 * buscador y filtro por tipo de comida. Las cifras (kcal) solo salen si el nutricionista no se las oculta.
 */
export function RecipeBookSheet({ open, onClose, recipes, hideNumbers, allergies = '', picks, onServings, onSeeCart }: {
  open: boolean; onClose: () => void; recipes: RecipeRow[]; hideNumbers?: boolean
  /** Lo que el cliente dice que no tolera: se avisa en las recetas que lo llevan. */
  allergies?: string
  /** Recetas que ya están en la compra, y cómo cambiar sus raciones (0 = quitarla). */
  picks: RecipePick[]; onServings: (recipeId: string, servings: number) => void
  /** Cierra el libro y lleva a la lista, que está al final de una página larga. */
  onSeeCart: () => void
}) {
  const [query, setQuery] = useState('')
  const [mealType, setMealType] = useState<MealType | null>(null)
  const [viewing, setViewing] = useState<RecipeRow | null>(null)

  const shown = filterRecipes(recipes, { query, mealType })
  const typesPresent = MEAL_TYPES.filter(m => recipes.some(r => r.meal_type === m.id))
  const close = () => { setViewing(null); onClose() }
  const seeCart = () => { setViewing(null); onSeeCart() }
  const inCartCount = picks.filter(p => recipes.some(r => r.id === p.recipeId)).length

  if (viewing) {
    const items = ((viewing.items as EditableItem[] | null) || []).filter(i => i.foodName)
    const inCart = picks.find(p => p.recipeId === viewing.id)
    const kcal = Math.round(sumItemMacros((viewing.items as EditableItem[] | null) || []).kcal)
    return (
      <BottomSheet open={open} onClose={close} title={viewing.name}>
        <div className="space-y-3">
          <button onClick={() => setViewing(null)} className="text-xs font-bold text-accent">← Todas las recetas</button>
          {viewing.photo_url && <img src={viewing.photo_url} alt={viewing.name} className="w-full aspect-video object-cover rounded-xl" />}
          <AllergyNotice allergies={allergies} audience="client" compact />
          {allergenTagConflicts(allergies, viewing.allergens).length > 0 && (
            <p className="rounded-xl bg-warn/10 text-warn px-3 py-2 text-xs font-semibold" role="alert">
              ⚠ Lleva {allergenTagConflicts(allergies, viewing.allergens).map(a => (ALLERGEN_LABELS[a] ?? a).toLowerCase()).join(' y ')}, que has indicado que no toleras. Pregúntale a tu nutricionista antes de hacerla.
            </p>
          )}
          {((viewing.allergens ?? []).length > 0 || viewing.servings) && (
            <p className="text-xs text-muted">
              {viewing.servings ? <>Para {viewing.servings} {viewing.servings === 1 ? 'ración' : 'raciones'}. </> : null}
              {(viewing.allergens ?? []).length > 0 ? <>Contiene: {(viewing.allergens ?? []).map(a => (ALLERGEN_LABELS[a] ?? a).toLowerCase()).join(', ')}.</> : null}
            </p>
          )}
          {(viewing.prep_minutes || (viewing.diet_types ?? []).length > 0) && (
            <p className="flex flex-wrap items-center gap-1.5 text-xs">
              {viewing.prep_minutes ? <span className="inline-flex items-center gap-1 text-muted"><Clock className="w-3 h-3" /> {viewing.prep_minutes} min</span> : null}
              {(viewing.diet_types ?? []).map(d => <span key={d} className="px-1.5 py-0.5 rounded-full bg-ok/10 text-ok font-medium">{d}</span>)}
            </p>
          )}
          {safeVideoUrl(viewing.video_url) && (
            <a href={safeVideoUrl(viewing.video_url)!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs font-bold text-accent"><PlayCircle className="w-4 h-4" /> Ver el vídeo</a>
          )}
          {!hideNumbers && kcal > 0 && <p className="text-xs text-muted">Aprox. {kcal} kcal la receta entera</p>}
          {items.length > 0 && (
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-muted mb-1.5">Ingredientes</p>
              <ul className="space-y-1">
                {items.map(i => (
                  <li key={i.id} className="text-sm flex justify-between gap-2">
                    <span>{i.foodName}</span><span className="text-muted">{i.quantity} {i.unit}</span>
                  </li>
                ))}
              </ul>
              {inCart ? (
                <div className="mt-3 rounded-xl bg-ok/10 p-3 space-y-2">
                  <p className="text-sm font-semibold text-ok flex items-center gap-1.5"><Check className="w-4 h-4" /> En tu compra</p>
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <ServingsStepper value={inCart.servings} onChange={n => onServings(viewing.id, n)} label={viewing.name} />
                    <button onClick={() => onServings(viewing.id, 0)} className="text-xs font-bold text-muted hover:text-warn py-2">Quitar</button>
                  </div>
                  <button onClick={seeCart} className="text-xs font-bold text-accent py-1">Ver la lista de la compra →</button>
                </div>
              ) : (
                <button onClick={() => onServings(viewing.id, recipeServings(viewing))}
                  className="mt-3 w-full flex items-center justify-center gap-2 rounded-xl bg-accent text-white text-sm font-bold py-3 hover:opacity-90 transition-opacity">
                  <ShoppingCart className="w-4 h-4" /> Añadir a la compra
                </button>
              )}
            </div>
          )}
          {viewing.steps ? (
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-muted mb-1.5 flex items-center gap-1.5"><ChefHat className="w-3.5 h-3.5" /> Preparación</p>
              <p className="text-sm whitespace-pre-line leading-relaxed">{viewing.steps}</p>
            </div>
          ) : (
            <p className="text-sm text-muted">Esta receta todavía no tiene pasos de preparación.</p>
          )}
        </div>
      </BottomSheet>
    )
  }

  return (
    <BottomSheet open={open} onClose={close} title="Libro de recetas">
      <div className="space-y-3">
        <AllergyNotice allergies={allergies} audience="client" compact />
        {inCartCount > 0 && (
          <button onClick={seeCart} className="w-full flex items-center gap-2 rounded-xl bg-ok/10 text-ok text-sm font-semibold px-3 py-2.5 text-left">
            <ShoppingCart className="w-4 h-4 flex-shrink-0" />
            <span className="flex-1">{inCartCount} {inCartCount === 1 ? 'receta' : 'recetas'} en tu compra</span>
            <span className="text-xs font-bold">Ver lista →</span>
          </button>
        )}
        {recipes.length > 4 && (
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2" aria-hidden />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Buscar una receta…" aria-label="Buscar recetas"
              className="w-full pl-9 pr-3 py-2 bg-bg border border-border rounded-xl text-sm outline-none focus:ring-2 focus:ring-accent/20" />
          </div>
        )}
        {typesPresent.length > 1 && (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Tipo de comida">
            {typesPresent.map(m => (
              <button key={m.id} onClick={() => setMealType(mealType === m.id ? null : m.id)} aria-pressed={mealType === m.id}
                className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${mealType === m.id ? 'bg-ink text-white' : 'bg-bg-alt text-muted hover:text-ink'}`}>{m.label}</button>
            ))}
          </div>
        )}
        {shown.length === 0 ? (
          <p className="text-sm text-muted text-center py-4">Ninguna receta encaja con eso.</p>
        ) : (
          <div className="space-y-2">
            {shown.map(r => (
              <button key={r.id} onClick={() => setViewing(r)} className="w-full flex items-center gap-3 bg-bg-alt hover:bg-accent/5 rounded-xl p-2.5 text-left transition-colors">
                {r.photo_url ? <img src={r.photo_url} alt="" className="w-14 h-14 rounded-lg object-cover flex-shrink-0" /> : <div className="w-14 h-14 rounded-lg bg-bg flex-shrink-0 flex items-center justify-center"><ChefHat className="w-5 h-5 text-muted" /></div>}
                <span className="min-w-0">
                  <span className="block text-sm font-semibold truncate">
                    {picks.some(p => p.recipeId === r.id) && <ShoppingCart className="w-3.5 h-3.5 text-ok inline mr-1 -mt-0.5" aria-label="En tu compra" />}{r.name}
                  </span>
                  <span className="block text-xs text-muted truncate">
                    {[mealTypeLabel(r.meal_type), r.prep_minutes ? `${r.prep_minutes} min` : '', ...(r.diet_types ?? []), ...(r.tags ?? []).map(t => `#${t}`)].filter(Boolean).join(' · ') || 'Receta'}
                  </span>
                  {allergenTagConflicts(allergies, r.allergens).length > 0 && (
                    <span className="block text-xs font-semibold text-warn">⚠ Lleva {allergenTagConflicts(allergies, r.allergens).map(a => (ALLERGEN_LABELS[a] ?? a).toLowerCase()).join(' y ')}</span>
                  )}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </BottomSheet>
  )
}
