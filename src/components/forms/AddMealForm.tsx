'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Search, Sparkles, ChevronDown, Check, X, Loader2, Trash2, CheckCircle2, Camera, Scale, Utensils, UtensilsCrossed, Sunrise, Sun, Moon, Apple, GlassWater, Soup, PenTool, BookmarkCheck, ImagePlus, Database } from 'lucide-react';
import { useAddMealViewModel } from '@/viewmodels/useAddMealViewModel';
import { LoadingSpinner } from '../ui/LoadingSpinner';
import { addMealsAction, deleteMealAction } from '@/actions/health';
import toast from 'react-hot-toast';
import { t, getLocale, isAbroad } from '@/lib/i18n';
import { resolveFoodName } from '@/lib/mistral-ocr';
import { useTranslation } from '@/hooks/useTranslation';
import { buildPromptMealEntries, type PromptMealBatchResult } from '@/lib/ai-prompt-meal';
import { buildManualFoodStoragePayload, getFoodLabelInputAttributes } from '@/lib/manual-food-storage';

// Makro renk kodları
const MACRO_COLORS = {
  carbs: '#60a5fa',
  protein: '#4ade80',
  fat: '#facc15',
  sugar: '#f472b6',
  calories: '#fb923c'
};

type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';
type SearchStep = 'idle' | 'searching' | 'results' | 'gemini_form' | 'gemini_loading' | 'gemini_result' | 'manual_form' | 'manual_loading' | 'prompt_form' | 'prompt_loading' | 'prompt_result';

import { getSmartPortionOptions, type FoodPortionOption } from '@/lib/food-portions';
import { getPortionChoices } from '@/lib/food-portion-data';

interface DBFoodResult {
  id: string;
  food_name: string;
  food_name_en: string | null;
  unit_type: 'gram' | 'adet' | 'piece' | 'kase' | 'bardak' | 'tabak' | 'çay kaşığı' | 'tatlı kaşığı' | 'çorba kaşığı' | 'yemek kaşığı' | string;
  per_unit: { calories: number; protein_g: number; carbs_g: number; fat_g: number; sugar_g?: number; fiber_g?: number };
  portions?: Array<{ name: string; gram_weight: number; label?: string }>;
  brand_name: string | null;
  source: string;
  provider?: 'gemini' | 'openrouter' | null;
  is_custom?: boolean;
}

interface SelectedFood {
  id: string | null;
  name: string;
  unit_type: 'gram' | 'adet' | 'piece' | 'kase' | 'bardak' | 'tabak' | 'çay kaşığı' | 'tatlı kaşığı' | 'çorba kaşığı' | 'yemek kaşığı' | string;
  per_unit: { calories: number; protein_g: number; carbs_g: number; fat_g: number; sugar_g?: number; fiber_g?: number };
  portions?: Array<{ name: string; gram_weight: number; label?: string }>;
  brand_name?: string | null;
  is_custom?: boolean;
  is_prompt?: boolean;
  serving_description?: string;
}

function getPortionOptions(food: SelectedFood): FoodPortionOption[] {
  if (food.unit_type !== 'gram') {
    const options: FoodPortionOption[] = [
      { name: `1 ${food.unit_type}`, gram_weight: 1 },
      { name: `Yarım (0.5 ${food.unit_type})`, gram_weight: 0.5 },
      { name: '1 Porsiyon', gram_weight: 1 }
    ];

    if (food.portions && food.portions.length > 0) {
      for (const p of food.portions) {
        if (!options.some(o => o.name.toLowerCase() === p.name.toLowerCase())) {
          options.push({ name: p.name, gram_weight: p.gram_weight, label: p.label });
        }
      }
    }
    return options;
  }

  // FatSecret style: the food's own measured portions when it has them, otherwise the usual ones for its kind.
  return getPortionChoices(food.portions, getSmartPortionOptions({
    name: food.name,
    unit_type: food.unit_type,
    portions: food.portions
  }));
}

/** The choice where the amount typed is in grams (or the food's own unit), for foods picked with a gram amount. */
function gramsChoiceIndex(food: SelectedFood): number {
  if (food.unit_type !== 'gram') return 0;
  return Math.max(0, getPortionOptions(food).findIndex(o => o.isRawGram));
}

interface SessionAddedMeal {
  entry_id: string;
  food_name: string;
  quantity: number;
  unit_type: string;
  serving_description: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  sugar_g: number;
  type: string;
}
const MEAL_OPTIONS: { id: MealType; label: string; labelEn: string; icon: React.ComponentType<{ size?: number; className?: string }> }[] = [
  { id: 'breakfast', label: 'Kahvaltı', labelEn: 'Breakfast', icon: Sunrise },
  { id: 'lunch', label: 'Öğle', labelEn: 'Lunch', icon: Sun },
  { id: 'dinner', label: 'Akşam', labelEn: 'Dinner', icon: Moon },
  { id: 'snack', label: 'Ara Öğün', labelEn: 'Snack', icon: Apple }
];

/** The name a portion choice is shown with; the grams choice is translated. */
function portionLabel(opt: FoodPortionOption | undefined, isEn: boolean): string {
  if (!opt) return '';
  if (opt.isRawGram && opt.name === 'Gram') return isEn ? 'Grams' : 'Gram';
  return opt.name;
}

function getPortionIcon(name: string, isRaw?: boolean) {
  if (name.includes('Bardak')) return <GlassWater size={15} className="text-blue-400 shrink-0" />;
  if (name.includes('Kase')) return <Soup size={15} className="text-amber-400 shrink-0" />;
  if (name.includes('Kaşık')) return <Utensils size={15} className="text-orange-400 shrink-0" />;
  if (name.includes('Dilim')) return <UtensilsCrossed size={15} className="text-yellow-400 shrink-0" />;
  if (isRaw) return <Scale size={15} className="text-[var(--primary)] shrink-0" />;
  return <Utensils size={15} className="text-[var(--primary)] shrink-0" />;
}

export function AddMealForm({ onClose, onSuccess, currentDate, onOpenAIPhoto }: { onClose: () => void; onSuccess: () => void; currentDate?: string; onOpenAIPhoto?: () => void }) {
  const { locale, isAbroad: userAbroad } = useTranslation();
  const isEn = userAbroad || locale === 'en';

  const {
    type: mealType, setType: setMealType,
    foodName, setFoodName,
    servingDescription, setServingDescription,
    quantity, setQuantity,
    unitType, setUnitType,
    calories, setCalories,
    protein, setProtein,
    carbs, setCarbs,
    fat, setFat,
    sugar, setSugar,
    fatsecretFoodId: foodCacheId, setFatsecretFoodId: setFoodCacheId,
    saveAsRecipe, setSaveAsRecipe,
    savedFoods, recentByType, isLoadingSaved,
    selectedSavedFoods, setSelectedSavedFoods,
    isLoading, handleSubmit, handleMultiSubmit
  } = useAddMealViewModel(onSuccess, currentDate);

  const [activeTab, setActiveTab] = useState<'new' | 'manual' | 'saved'>('new');
  const [searchStep, setSearchStep] = useState<SearchStep>('idle');
  const [searchResults, setSearchResults] = useState<DBFoodResult[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFood, setSelectedFood] = useState<SelectedFood | null>(null);
  const [selectedPortionIdx, setSelectedPortionIdx] = useState<number>(0);
  const [amount, setAmount] = useState('100');
  const [isPortionMenuOpen, setIsPortionMenuOpen] = useState(false);
  const portionSelectRef = useRef<HTMLDivElement>(null);

  const availablePortions = useMemo(() => {
    if (!selectedFood) return [];
    return getPortionOptions(selectedFood);
  }, [selectedFood]);
  const [geminiResult, setGeminiResult] = useState<any>(null);
  const [showDropdown, setShowDropdown] = useState(true);
  const [manualBrand, setManualBrand] = useState('');
  const [manualCalories, setManualCalories] = useState('');
  const [manualProtein, setManualProtein] = useState('');
  const [manualCarbs, setManualCarbs] = useState('');
  const [manualFat, setManualFat] = useState('');
  const [manualSugar, setManualSugar] = useState('');
  const [saveManualFoodToDatabase, setSaveManualFoodToDatabase] = useState(false);
  const [isOcrLoading, setIsOcrLoading] = useState(false);
  const [isOcrReady, setIsOcrReady] = useState(false);
  const [ocrProvider, setOcrProvider] = useState<'gemini' | 'mistral'>('gemini');
  const [promptMealText, setPromptMealText] = useState('');
  const [promptMealUseDatabase, setPromptMealUseDatabase] = useState(false);
  const [promptMealResult, setPromptMealResult] = useState<PromptMealBatchResult | null>(null);
  const [isPromptMealSaving, setIsPromptMealSaving] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const searchTimer = useRef<NodeJS.Timeout | undefined>(undefined);

  // Ölçü birimi menüsü dışına tıklanınca kapat
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (portionSelectRef.current && !portionSelectRef.current.contains(event.target as Node)) {
        setIsPortionMenuOpen(false);
      }
    };
    if (isPortionMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isPortionMenuOpen]);

  // Otomatik öğün seçimi
  useEffect(() => {
    const hour = new Date().getHours();
    if (hour < 10) setMealType('breakfast');
    else if (hour < 15) setMealType('lunch');
    else if (hour < 21) setMealType('dinner');
    else setMealType('snack');
  }, [setMealType]);

  // Arama debounce
  useEffect(() => {
    if (selectedFood) return;
    
    if (!searchQuery || searchQuery.length < 2) {
      setSearchStep('idle');
      setSearchResults([]);
      return;
    }

    clearTimeout(searchTimer.current);
    setSearchStep('searching');
    setShowDropdown(true);

    searchTimer.current = setTimeout(async () => {
      try {
        const lang = getLocale();
        const abroad = isAbroad() ? '1' : '0';
        const res = await fetch(`/api/food/search?query=${encodeURIComponent(searchQuery)}&lang=${lang}&is_abroad=${abroad}`);
        const data = await res.json();
        setSearchResults(data.foods || []);
        setSearchStep('results');
      } catch {
        setSearchResults([]);
        setSearchStep('results');
      }
    }, 400);

    return () => clearTimeout(searchTimer.current);
  }, [searchQuery, selectedFood]);

  // Miktar veya porsiyon değişince makroları yeniden hesapla
  useEffect(() => {
    if (!selectedFood) return;
    const qty = parseFloat(amount) || 0;
    const p = selectedFood.per_unit;

    const opt = availablePortions[selectedPortionIdx];
    let effectiveMultiplier = qty;
    let desc = `${qty} ${unitType}`;

    if (selectedFood.is_prompt) {
      effectiveMultiplier = qty;
      desc = qty === 1 ? (selectedFood.serving_description || '1 porsiyon') : `${qty} x ${selectedFood.serving_description || 'porsiyon'}`;
    } else

    if (selectedFood.unit_type === 'gram') {
      if (opt && !opt.isRawGram) {
        effectiveMultiplier = qty * opt.gram_weight;
        desc = qty === 1 ? `${opt.name} (${Math.round(effectiveMultiplier)}g)` : `${qty} x ${opt.name} (${Math.round(effectiveMultiplier)}g)`;
      } else {
        effectiveMultiplier = qty;
        desc = `${qty} gram`;
      }
    } else {
      effectiveMultiplier = qty * (opt?.gram_weight || 1);
      desc = qty === 1 ? (opt?.name || `1 ${unitType}`) : `${qty} ${unitType}`;
    }

    setCalories(Math.round(p.calories * effectiveMultiplier).toString());
    setProtein((Math.round(p.protein_g * effectiveMultiplier * 10) / 10).toString());
    setCarbs((Math.round(p.carbs_g * effectiveMultiplier * 10) / 10).toString());
    setFat((Math.round(p.fat_g * effectiveMultiplier * 10) / 10).toString());
    setSugar((Math.round((p.sugar_g || 0) * effectiveMultiplier * 10) / 10).toString());
    setQuantity(effectiveMultiplier.toString());
    setServingDescription(desc);
  }, [amount, selectedFood, selectedPortionIdx, availablePortions, unitType]);

  const handleSelectFromDB = (food: DBFoodResult) => {
    const sel: SelectedFood = {
      id: food.id,
      name: food.food_name,
      unit_type: food.unit_type,
      per_unit: { 
        calories: food.per_unit.calories, 
        protein_g: food.per_unit.protein_g, 
        carbs_g: food.per_unit.carbs_g, 
        fat_g: food.per_unit.fat_g,
        sugar_g: food.per_unit.sugar_g || 0,
        fiber_g: food.per_unit.fiber_g || 0
      },
      portions: food.portions || [],
      brand_name: food.brand_name || null,
      is_custom: food.is_custom
    };
    setSelectedFood(sel);
    setFoodName(food.food_name);
    setFoodCacheId(food.id);
    setGeminiResult(food.provider ? { provider: food.provider, cached: true } : null);
    setUnitType((food.unit_type === 'piece' ? 'adet' : food.unit_type) as any);

    const opts = getPortionOptions(sel);
    setSelectedPortionIdx(0);
    const firstOpt = opts[0];
    setAmount(firstOpt?.isRawGram ? '100' : '1');

    setShowDropdown(false);
    setSearchStep('idle');
  };

  const handleSelectRecent = async (food: any) => {
    let detectedUnit = food.unit_type || 'gram';
    if (!food.unit_type && food.serving_description) {
      const descLower = food.serving_description.toLowerCase();
      if (descLower.includes('adet') || descLower.includes('porsiyon')) {
        detectedUnit = 'adet';
      }
    }

    let perUnit = food.per_unit;

    // Eğer per_unit yoksa veya makrolar 0 gelmişse FoodCache'ten arama yapıp güncel verileri alalım
    if (!perUnit || (perUnit.protein_g === 0 && perUnit.carbs_g === 0 && perUnit.fat_g === 0)) {
      try {
        const lang = getLocale();
        const abroad = isAbroad() ? '1' : '0';
        const res = await fetch(`/api/food/search?query=${encodeURIComponent(food.food_name)}&lang=${lang}&is_abroad=${abroad}`);
        const data = await res.json();
        const match = data.foods?.find((f: any) => f.food_name.toLowerCase() === food.food_name.toLowerCase()) || data.foods?.[0];
        if (match) {
          detectedUnit = match.unit_type || detectedUnit;
          perUnit = match.per_unit;
        }
      } catch (e) {
        console.error('Besin verisi arama hatası:', e);
      }
    }

    if (!perUnit) {
      const qtyCalc = Number(food.quantity) > 0 ? Number(food.quantity) : (detectedUnit === 'gram' ? 100 : 1);
      perUnit = {
        calories: (Number(food.calories) || 0) / qtyCalc,
        protein_g: (Number(food.protein_g) || 0) / qtyCalc,
        carbs_g: (Number(food.carbs_g) || 0) / qtyCalc,
        fat_g: (Number(food.fat_g) || 0) / qtyCalc,
        sugar_g: (Number(food.sugar_g) || 0) / qtyCalc
      };
    }

    const qty = Number(food.quantity) > 0 ? Number(food.quantity) : (detectedUnit === 'gram' ? 100 : 1);

    const recentSel: SelectedFood = {
      id: food.food_cache_id || food.fatsecret_food_id || food.id || null,
      name: food.food_name,
      unit_type: detectedUnit,
      per_unit: perUnit
    };
    setSelectedFood(recentSel);
    setSelectedPortionIdx(gramsChoiceIndex(recentSel));
    setFoodName(food.food_name);
    setFoodCacheId(food.food_cache_id || food.fatsecret_food_id || food.id || null);
    setUnitType(detectedUnit);
    setAmount(qty.toString());
    setShowDropdown(false);
  };

  const handleGeminiSearch = async () => {
    if (!searchQuery || !amount) return;
    setSearchStep('gemini_loading');
    setShowDropdown(false);

    try {
      const res = await fetch('/api/food/gemini', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ food_name: searchQuery, amount: parseFloat(amount), unit: unitType })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI besin araması başarısız oldu.');

      setGeminiResult(data);
      const aiSel: SelectedFood = {
        id: null,
        name: data.food_name,
        unit_type: data.unit_type,
        per_unit: data.per_unit
      };
      setSelectedFood(aiSel);
      setSelectedPortionIdx(gramsChoiceIndex(aiSel));
      setFoodName(data.food_name);
      setFoodCacheId(null);
      setCalories(data.calculated.calories.toString());
      setProtein(data.calculated.protein_g.toString());
      setCarbs(data.calculated.carbs_g.toString());
      setFat(data.calculated.fat_g.toString());
      setSugar(data.calculated.sugar_g.toString());
      setQuantity(amount);
      setServingDescription(`${amount} ${unitType}`);
      setSearchStep('gemini_result');
    } catch (err: any) {
      toast.error(err.message || 'AI besin değeri alınamadı. Manuel giriş yapabilirsiniz.');
      setSearchStep('gemini_form');
    }
  };

  const handlePromptMealCalculation = async () => {
    if (!promptMealText.trim()) {
      toast.error(isEn ? 'Describe what you ate first.' : 'Önce ne yediğinizi yazın.');
      return;
    }
    setSearchStep('prompt_loading');
    setShowDropdown(false);
    try {
      const response = await fetch('/api/food/prompt-meal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: promptMealText, useDatabase: promptMealUseDatabase }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'AI tarif hesabı başarısız oldu.');
      const result = data as PromptMealBatchResult;
      if (!Array.isArray(result.items) || result.items.length === 0) throw new Error('AI eklenecek ürün bulamadı.');
      setPromptMealResult(result);
      setFoodCacheId(null);
      setSaveAsRecipe(false);
      setSearchStep('prompt_result');
      toast.success(isEn ? `${result.items.length} items are ready for review.` : `${result.items.length} ürün kontrol için hazır.`);
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'AI tarif hesabı başarısız oldu.');
      setSearchStep('prompt_form');
    }
  };

  const handlePromptMealAddAll = async () => {
    if (!promptMealResult) return;
    setIsPromptMealSaving(true);
    try {
      const entries = buildPromptMealEntries(promptMealResult, currentDate || new Date().toISOString());
      const result = await addMealsAction(entries);
      if (!result.success) throw new Error(result.error || 'Öğünler eklenemedi.');
      setAddedCount((count) => count + entries.length);
      setSessionAddedMeals((items) => [
        ...entries.map((entry, index) => ({
          entry_id: result.entry_ids?.[index] || `${entry.food_name}-${index}`,
          food_name: entry.food_name,
          quantity: entry.quantity,
          unit_type: entry.unit_type || 'porsiyon',
          serving_description: entry.serving_description,
          calories: entry.calories,
          protein_g: entry.protein_g,
          carbs_g: entry.carbs_g,
          fat_g: entry.fat_g,
          sugar_g: entry.sugar_g || 0,
          type: entry.type,
        })),
        ...items,
      ]);
      toast.success(isEn ? `${entries.length} foods added to their meals.` : `${entries.length} ürün ilgili öğünlerine eklendi.`);
      onSuccess();
      handleClearSelection();
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'Öğünler eklenemedi.');
    } finally {
      setIsPromptMealSaving(false);
    }
  };

  const handleManualSubmit = async () => {
    if (!searchQuery || !manualCalories || !manualProtein || !manualCarbs || !manualFat || !manualSugar) {
      toast.error('Lütfen kalori, karp, protein, yağ ve şeker alanlarını doldurun.');
      return;
    }
    setSearchStep('manual_loading');
    setShowDropdown(false);

    try {
      const res = await fetch('/api/food/manual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          food_name: searchQuery, 
          brand_name: manualBrand,
          unit_type: unitType,
          calories: manualCalories,
          protein_g: manualProtein,
          carbs_g: manualCarbs,
          fat_g: manualFat,
          sugar_g: manualSugar
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Manuel ekleme hatası');

      const manualSel: SelectedFood = {
        id: data.food.id,
        name: data.food.food_name,
        unit_type: data.food.unit_type,
        per_unit: data.food.per_unit
      };
      setSelectedFood(manualSel);
      setSelectedPortionIdx(gramsChoiceIndex(manualSel));
      setFoodName(data.food.food_name);
      setFoodCacheId(data.food.id);
      
      const qty = parseFloat(amount) || (unitType === 'gram' ? 100 : 1);
      const p = data.food.per_unit;
      setCalories(Math.round(p.calories * qty).toString());
      setProtein((Math.round(p.protein_g * qty * 10) / 10).toString());
      setCarbs((Math.round(p.carbs_g * qty * 10) / 10).toString());
      setFat((Math.round(p.fat_g * qty * 10) / 10).toString());
      setSugar((Math.round((p.sugar_g || 0) * qty * 10) / 10).toString());
      setQuantity(qty.toString());
      setServingDescription(`${qty} ${unitType}`);
      setSearchStep('gemini_result');
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || 'Manuel ekleme başarısız oldu.');
      setSearchStep('manual_form');
    }
  };

  const handleLabelImage = async (file: File | undefined) => {
    if (!file) return;
    setIsOcrLoading(true);
    try {
      const formData = new FormData();
      formData.append('image', file);
      formData.append('provider', ocrProvider);
      const res = await fetch('/api/food/ocr', { method: 'POST', body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Etiket okunamadı.');

      const nutrition = data.nutrition;
      const foodName = resolveFoodName(searchQuery, nutrition.food_name);
      setSearchQuery(foodName);
      setManualBrand(nutrition.brand_name || '');
      setManualCalories(String(nutrition.calories));
      setManualProtein(String(nutrition.protein_g));
      setManualCarbs(String(nutrition.carbs_g));
      setManualFat(String(nutrition.fat_g));
      setManualSugar(String(nutrition.sugar_g));
      setUnitType('gram');
      setAmount('100');
      setFoodName(foodName);
      setCalories(String(nutrition.calories));
      setProtein(String(nutrition.protein_g));
      setCarbs(String(nutrition.carbs_g));
      setFat(String(nutrition.fat_g));
      setSugar(String(nutrition.sugar_g));
      setQuantity('100');
      setServingDescription('100 gram');
      setFoodCacheId(null);
      setIsOcrReady(true);
      toast.success(t('forms.foodLabelOcrSuccess'));
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'Etiket okunamadı.');
    } finally {
      setIsOcrLoading(false);
      if (cameraInputRef.current) cameraInputRef.current.value = '';
      if (galleryInputRef.current) galleryInputRef.current.value = '';
    }
  };

  const handleClearSelection = () => {
    setSelectedFood(null);
    setGeminiResult(null);
    setFoodName('');
    setSearchQuery('');
    setFoodCacheId(null);
    setCalories('');
    setProtein('0');
    setCarbs('0');
    setFat('0');
    setSugar('0');
    setManualCalories('');
    setManualProtein('');
    setManualCarbs('');
    setManualFat('');
    setManualSugar('');
    setManualBrand('');
    setSaveManualFoodToDatabase(false);
    setPromptMealText('');
    setPromptMealUseDatabase(false);
    setPromptMealResult(null);
    setIsOcrReady(false);
    setSearchStep('idle');
    setSearchResults([]);
    setShowDropdown(true);
    setTimeout(() => searchRef.current?.focus(), 100);
  };

  const [addedCount, setAddedCount] = useState(0);
  const [sessionAddedMeals, setSessionAddedMeals] = useState<SessionAddedMeal[]>([]);

  const handleSavedRecipeClick = (recipe: Record<string, unknown>) => {
    const id = recipe.id as string;
    if (selectedSavedFoods.includes(id)) {
      setSelectedSavedFoods(selectedSavedFoods.filter(i => i !== id));
    } else {
      setSelectedSavedFoods([...selectedSavedFoods, id]);
    }
  };

  const onFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (activeTab === 'saved') {
      const countToAdd = selectedSavedFoods.length;
      const ok = await handleMultiSubmit(e);
      if (ok) {
        setAddedCount(prev => prev + countToAdd);
      }
    } else {
      let foodCacheId: string | undefined;
      if (activeTab === 'manual' && saveManualFoodToDatabase) {
        try {
          const payload = buildManualFoodStoragePayload({
            foodName,
            brandName: '',
            unitType,
            quantity,
            calories,
            protein,
            carbs,
            fat,
            sugar,
          });
          const response = await fetch('/api/food/manual', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          const data = await response.json();
          if (!response.ok) throw new Error(data.error || 'Besin veritabanına kaydedilemedi.');
          foodCacheId = data.food?.id;
          if (!foodCacheId) throw new Error('Besin veritabanı kaydı oluşturulamadı.');
        } catch (error) {
          toast.error(error instanceof Error ? error.message : 'Besin veritabanına kaydedilemedi.');
          return;
        }
      }

      const res = await handleSubmit(e, { foodCacheId });
      if (res.success) {
        setAddedCount(prev => prev + 1);
        if (res.item) {
          setSessionAddedMeals(prev => [res.item, ...prev]);
        }
        handleClearSelection();
      }
    }
  };

  const handleRemoveSessionMeal = async (item: SessionAddedMeal) => {
    try {
      const res = await deleteMealAction({
        date: new Date().toISOString(),
        entry_id: item.entry_id,
        type: item.type || mealType
      });
      if (res.success) {
        setSessionAddedMeals(prev => prev.filter(i => i.entry_id !== item.entry_id));
        setAddedCount(prev => Math.max(0, prev - 1));
        toast.success(`"${item.food_name}" kaldırıldı`);
        onSuccess();
      } else {
        toast.error(res.error || "Silinirken hata oluştu.");
      }
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const calcNutrients = () => {
    const c = parseFloat(calories) || 0;
    const p = parseFloat(protein) || 0;
    const cb = parseFloat(carbs) || 0;
    const f = parseFloat(fat) || 0;
    const s = parseFloat(sugar) || 0;
    const total = p * 4 + cb * 4 + f * 9;
    return {
      calories: c,
      protein: p,
      carbs: cb,
      fat: f,
      sugar: s,
      proteinPct: total > 0 ? Math.round((p * 4 / total) * 100) : 0,
      carbsPct: total > 0 ? Math.round((cb * 4 / total) * 100) : 0,
      fatPct: total > 0 ? Math.round((f * 9 / total) * 100) : 0
    };
  };

  const nutrients = calcNutrients();

  return (
    <form
      onSubmit={onFormSubmit}
      className="flex flex-col gap-5"
    >
      <input ref={cameraInputRef} type="file" {...getFoodLabelInputAttributes('camera')} className="sr-only" onChange={(event) => handleLabelImage(event.target.files?.[0])} />
      <input ref={galleryInputRef} type="file" {...getFoodLabelInputAttributes('gallery')} className="sr-only" onChange={(event) => handleLabelImage(event.target.files?.[0])} />
      {/* ── AI PHOTO BUTTON ── */}
      {onOpenAIPhoto && (
        <button
          type="button"
          onClick={onOpenAIPhoto}
          className="w-full py-3 px-4 rounded-2xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 text-xs font-bold transition-all shadow-md flex items-center justify-center gap-2 group cursor-pointer"
        >
          <Camera size={18} className="group-hover:scale-110 transition-transform" />
                    <span>{isEn ? "Add from a photo" : "Fotoğraftan ekle"}</span>
        </button>
      )}

      {/* ── TABS ── */}
      <div className="flex p-1 bg-[rgba(255,255,255,0.04)] rounded-2xl">
        {(['new', 'manual', 'saved'] as const).map(tab => (
          <button
            key={tab}
            type="button"
            onClick={() => {
              setActiveTab(tab);
              if (tab === 'manual') {
                setShowDropdown(false);
                if (searchQuery.trim() && !foodName) {
                  setFoodName(searchQuery.trim());
                }
              }
            }}
            className={`flex-1 py-2.5 rounded-xl text-[13px] font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === tab
                ? 'bg-[var(--primary)] text-black shadow-sm font-bold'
                : 'text-[var(--on-surface-variant)] hover:text-white'
            }`}
          >
            {tab === 'manual' && <PenTool size={13} className={activeTab === 'manual' ? 'text-black' : 'text-emerald-400'} />}
            <span>
              {tab === 'new' 
                ? (isEn ? 'Search & AI' : 'Besin Ara') 
                : tab === 'manual' 
                ? (isEn ? 'Manual Entry' : 'Elle Gir') 
                : (isEn ? 'Saved' : 'Kaydedilenler')}
            </span>
          </button>
        ))}
      </div>

      {/* ── ÖĞÜN SEÇİMİ ── */}
      <div className="flex gap-2">
        {MEAL_OPTIONS.map(m => {
          const IconComp = m.icon;
          const isSelected = mealType === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => { setMealType(m.id); setShowDropdown(true); }}
              className={`flex-1 py-2.5 flex flex-col items-center gap-1 rounded-2xl text-[11px] font-semibold transition-all ${
                isSelected
                  ? 'bg-[rgba(255,255,255,0.12)] text-white ring-1 ring-[rgba(255,255,255,0.2)]'
                  : 'bg-[rgba(255,255,255,0.03)] text-[var(--on-surface-variant)] hover:bg-[rgba(255,255,255,0.06)] hover:text-white'
              }`}
            >
              <IconComp size={18} className={isSelected ? 'text-[var(--primary)]' : 'text-[var(--on-surface-variant)]'} />
              <span>{isEn ? m.labelEn : m.label}</span>
            </button>
          );
        })}
      </div>

      {/* ── BU OTURUMDA EKLENEN ÖĞÜNLER LİSTESİ ── */}
      {sessionAddedMeals.length > 0 && (
        <div className="flex flex-col gap-2 p-3.5 bg-[rgba(74,222,128,0.06)] border border-[rgba(74,222,128,0.2)] rounded-2xl animate-fade-in">
          <div className="flex items-center justify-between px-1">
            <span className="text-[12px] font-semibold text-emerald-400 flex items-center gap-1.5">
              <CheckCircle2 size={15} /> {isEn ? "Added this session" : "Bu Oturumda Eklenenler"} ({sessionAddedMeals.length})
            </span>
            <span className="text-[12px] font-bold text-emerald-300">
              {isEn ? "Total:" : "Toplam:"} {sessionAddedMeals.reduce((sum, item) => sum + item.calories, 0)} kcal
            </span>
          </div>
          <div className="flex flex-col gap-1.5 max-h-48 overflow-y-auto pr-1">
            {sessionAddedMeals.map((item) => (
              <div key={item.entry_id} className="flex items-center justify-between p-2.5 bg-[#161622] rounded-xl border border-[rgba(255,255,255,0.06)] hover:border-[rgba(255,255,255,0.12)] transition-colors">
                <div className="flex flex-col min-w-0 pr-2">
                  <span className="text-[13px] font-semibold text-white truncate">{item.food_name}</span>
                  <span className="text-[11px] text-[var(--on-surface-variant)] mt-0.5">
                    {item.serving_description || `${item.quantity} ${item.unit_type}`} — <strong className="text-emerald-400">{item.calories} kcal</strong> (P:{item.protein_g}g, {isEn ? 'C' : 'K'}:{item.carbs_g}g, {isEn ? 'F' : 'Y'}:{item.fat_g}g)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoveSessionMeal(item)}
                  className="p-1.5 text-red-400 hover:text-red-300 hover:bg-red-500/15 rounded-lg transition-colors shrink-0 cursor-pointer"
                  title={isEn ? "Remove meal" : "Öğünlerden Çıkar"}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'new' && (
        <div className="flex flex-col gap-4">

          {/* ── ARAMA ALANI ── */}
          {!selectedFood ? (
            <div className="flex flex-col gap-2 relative">
              <button
                type="button"
                onClick={() => { setSearchStep('prompt_form'); setShowDropdown(false); }}
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-[var(--primary)]/25 bg-[var(--primary)]/10 px-4 text-sm font-bold text-white transition-colors hover:bg-[var(--primary)]/15"
              >
                <Sparkles size={17} className="text-[var(--primary)]" />
                {isEn ? 'Describe what you ate' : 'Yediğini yazarak hesapla'}
              </button>
              {/* Input */}
              <div className="relative group">
                <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                  {searchStep === 'searching' || searchStep === 'gemini_loading'
                    ? <Loader2 className="text-[var(--primary)] animate-spin" size={20} />
                    : <Search className="text-[var(--primary)]" size={20} />
                  }
                </div>
                <input
                  ref={searchRef}
                  type="text"
                  autoFocus
                  value={searchQuery}
                  onChange={e => { setSearchQuery(e.target.value); setSelectedFood(null); setShowDropdown(true); }}
                  onFocus={() => setShowDropdown(true)}
                  placeholder={isEn ? "Search food (e.g. rice)" : "Yemek ara (ör. bulgur)"}
                  className="w-full bg-[#16161F] border-2 border-[rgba(255,255,255,0.06)] rounded-2xl py-4 pl-12 pr-4 text-[15px] font-medium text-white focus:outline-none focus:border-[var(--primary)] focus:shadow-[0_0_20px_rgba(var(--primary-rgb),0.12)] transition-all placeholder:text-[var(--on-surface-variant)] placeholder:font-normal"
                />
              </div>

              {/* Direct manual entry link */}
              <div className="flex items-center justify-between px-2 text-xs">
                <span className="text-[var(--on-surface-variant)]">{isEn ? "Not in food list?" : "Bulamadın mı?"}</span>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('manual');
                    if (searchQuery.trim()) {
                      setFoodName(searchQuery.trim());
                    }
                    setShowDropdown(false);
                  }}
                  className="text-[var(--primary)] hover:underline font-semibold flex items-center gap-1.5 cursor-pointer py-1"
                >
                  <PenTool size={13} />
                  <span>{isEn ? "Enter it yourself" : "Elle gir"}</span>
                </button>
              </div>

              {/* Dropdown */}
              {showDropdown && (
                <div className="w-full bg-[#1A1A26] border border-[rgba(255,255,255,0.08)] rounded-2xl overflow-hidden shadow-2xl max-h-72 overflow-y-auto">
                  {searchStep === 'searching' ? (
                    <div className="p-8 flex items-center justify-center gap-3 text-[var(--on-surface-variant)]">
                      <Loader2 size={18} className="animate-spin" />
                      <span className="text-sm">{isEn ? "Searching..." : "Aranıyor..."}</span>
                    </div>
                  ) : searchQuery.length >= 2 && searchResults.length > 0 ? (
                    <>
                      {/* DB Sonuçları */}
                      <div className="p-2.5 pb-1 text-[10px] text-[var(--on-surface-variant)] uppercase tracking-wider font-semibold px-4">
                        {isAbroad() || getLocale() === 'en' ? 'Database Results' : 'Veritabanı Sonuçları'}
                      </div>
                      {searchResults.map(food => (
                        <div
                          key={food.id}
                          onMouseDown={(e) => { e.preventDefault(); handleSelectFromDB(food); }}
                          className="px-4 py-3 hover:bg-[rgba(255,255,255,0.06)] cursor-pointer border-b border-[rgba(255,255,255,0.04)] last:border-0 transition-colors flex items-center justify-between gap-3"
                        >
                          <div className="flex flex-col min-w-0">
                            <div className="text-[13px] font-semibold text-white truncate flex items-center gap-1.5 flex-wrap">
                              {food.is_custom && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[var(--primary)]/15 text-[var(--primary)] border border-[var(--primary)]/30 shrink-0">
                                  {isAbroad() || getLocale() === 'en' ? 'Custom' : 'Özelim'}
                                </span>
                              )}
                              <span className="truncate">{food.food_name}</span>
                              {food.brand_name && (
                                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[var(--primary)]/15 text-[var(--primary)] border border-[var(--primary)]/20 shrink-0">
                                  {food.brand_name}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[var(--on-surface-variant)] mt-0.5 flex items-center gap-2">
                              <span>
                                {food.unit_type === 'gram'
                                  ? '100g'
                                  : (food.unit_type === 'piece' || isAbroad() || getLocale() === 'en' ? '1 piece' : '1 adet')} — {Math.round((food.per_unit?.calories || 0) * (food.unit_type === 'gram' ? 100 : 1))} kcal
                              </span>
                              {food.portions && food.portions.length > 0 && (
                                <span className="text-[10px] text-emerald-400">({food.portions[0].name})</span>
                              )}
                            </div>
                          </div>
                          <div className="flex gap-1.5 shrink-0">
                            <span className="text-[10px] px-1.5 py-0.5 rounded-md font-medium" style={{ background: 'rgba(96,165,250,0.15)', color: MACRO_COLORS.carbs }}>
                              {isAbroad() || getLocale() === 'en' ? 'C' : 'K'}{Math.round((food.per_unit?.carbs_g || 0) * (food.unit_type === 'gram' ? 100 : 1))}g
                            </span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded-md font-medium" style={{ background: 'rgba(74,222,128,0.15)', color: MACRO_COLORS.protein }}>
                              P{Math.round((food.per_unit?.protein_g || 0) * (food.unit_type === 'gram' ? 100 : 1))}g
                            </span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded-md font-medium" style={{ background: 'rgba(250,204,21,0.15)', color: MACRO_COLORS.fat }}>
                              {isAbroad() || getLocale() === 'en' ? 'F' : 'Y'}{Math.round((food.per_unit?.fat_g || 0) * (food.unit_type === 'gram' ? 100 : 1))}g
                            </span>
                          </div>
                        </div>
                      ))}
                      {/* AI ile ara butonu */}
                      <div className="flex border-t border-[rgba(255,255,255,0.05)]">
                        <div
                          onMouseDown={(e) => { e.preventDefault(); setSearchStep('gemini_form'); setShowDropdown(false); }}
                          className="flex-1 px-4 py-3 flex items-center gap-2 cursor-pointer hover:bg-[rgba(139,92,246,0.08)] transition-colors border-r border-[rgba(255,255,255,0.05)]"
                        >
                          <Sparkles size={16} className="text-[var(--primary)] shrink-0" />
                          <span className="text-[12px] text-[var(--primary)] font-medium">
                            {isAbroad() || getLocale() === 'en' ? 'Find with AI' : 'AI ile Bul'}
                          </span>
                        </div>
                        <div
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setActiveTab('manual');
                            if (searchQuery.trim()) {
                              setFoodName(searchQuery.trim());
                            }
                            setShowDropdown(false);
                          }}
                          className="flex-1 px-4 py-3 flex items-center justify-center gap-2 cursor-pointer hover:bg-[rgba(255,255,255,0.08)] transition-colors text-[var(--on-surface-variant)]"
                        >
                          <PenTool size={16} className="text-emerald-400 shrink-0" />
                          <span className="text-[12px] font-medium">
                            {isAbroad() || getLocale() === 'en' ? 'Add Manually (No DB)' : 'Manuel Ekle (DB\'siz)'}
                          </span>
                        </div>
                      </div>
                    </>
                  ) : searchQuery.length >= 2 ? (
                    <>
                      <div className="px-4 py-4 text-center text-[13px] text-[var(--on-surface-variant)]">
                        &quot;{searchQuery}&quot; {isEn ? "not found." : "bulunamadı."}
                      </div>
                      <div className="flex border-t border-[rgba(255,255,255,0.05)]">
                        <div
                          onMouseDown={(e) => { e.preventDefault(); setSearchStep('gemini_form'); setShowDropdown(false); }}
                          className="flex-1 px-4 py-3 flex items-center justify-center gap-2 cursor-pointer hover:bg-[rgba(139,92,246,0.08)] transition-colors border-r border-[rgba(255,255,255,0.05)]"
                        >
                          <Sparkles size={16} className="text-[var(--primary)] shrink-0" />
                          <span className="text-[12px] text-[var(--primary)] font-medium">{isEn ? "Find with AI" : "AI ile Bul"}</span>
                        </div>
                        <div
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setActiveTab('manual');
                            if (searchQuery.trim()) {
                              setFoodName(searchQuery.trim());
                            }
                            setShowDropdown(false);
                          }}
                          className="flex-1 px-4 py-3 flex items-center justify-center gap-2 cursor-pointer hover:bg-[rgba(255,255,255,0.08)] transition-colors text-[var(--on-surface-variant)]"
                        >
                          <PenTool size={16} className="text-emerald-400 shrink-0" />
                          <span className="text-[12px] font-medium">{isEn ? "Add Manually (No DB)" : "Manuel Ekle (DB'siz)"}</span>
                        </div>
                      </div>
                    </>
                  ) : (
                    /* Son Yemekler */
                    <div className="flex flex-col">
                      <div className="px-4 py-2 text-[10px] text-[var(--on-surface-variant)] uppercase tracking-wider font-semibold bg-[rgba(255,255,255,0.02)] border-b border-[rgba(255,255,255,0.05)]">
                        {isEn ? "Recently Added" : "Son Eklenenler"}
                      </div>
                      {(() => {
                        const recent = (recentByType?.[mealType] || []).filter((f: any) => f.food_name?.trim());
                        const favs = (savedFoods || []).filter((f: any) => f.food_name?.trim());
                        const combined = [...recent, ...favs];
                        const unique = Array.from(new Map(combined.map((f: any) => [f.food_name.toLowerCase(), f])).values()).slice(0, 8);

                        if (unique.length === 0) {
                          return <div className="px-4 py-6 text-center text-[13px] text-[var(--on-surface-variant)]">{isEn ? "No meals added yet" : "Henüz eklenen yemek yok"}</div>;
                        }
                        return unique.map((f: any, idx: number) => (
                          <div
                            key={idx}
                            onMouseDown={(e) => { e.preventDefault(); handleSelectRecent(f); }}
                            className="px-4 py-3 hover:bg-[rgba(255,255,255,0.05)] cursor-pointer border-b border-[rgba(255,255,255,0.04)] last:border-0 transition-colors flex items-center justify-between"
                          >
                            <div className="flex flex-col">
                              <span className="text-[13px] font-medium text-white">{f.food_name}</span>
                              <span className="text-[11px] text-[var(--on-surface-variant)]">{f.serving_description || `${f.quantity}g`}</span>
                            </div>
                            <span className="text-[13px] font-semibold text-[var(--primary)]">{f.calories} kcal</span>
                          </div>
                        ));
                      })()}
                    </div>
                  )}
                </div>
              )}

              {searchStep === 'prompt_form' && (
                <section className="mt-2 flex flex-col gap-3 rounded-2xl border border-[var(--primary)]/25 bg-[var(--primary)]/[0.06] p-4 animate-fade-in">
                  <div className="flex items-start gap-2">
                    <Sparkles size={17} className="mt-0.5 shrink-0 text-[var(--primary)]" />
                    <div><h3 className="text-sm font-bold text-white">{isEn ? 'Describe what you ate' : 'Yediğini anlat'}</h3><p className="mt-0.5 text-xs leading-5 text-white/65">{isEn ? 'For example: I ate one quarter of the dessert made with 1 pudding packet and half a biscuit packet.' : 'Örn: 1 paket puding ve yarım paket petibörle yaptığım tatlının dörtte birini yedim.'}</p></div>
                  </div>
                  <textarea
                    value={promptMealText}
                    onChange={(event) => setPromptMealText(event.target.value)}
                    maxLength={1500}
                    rows={4}
                    placeholder={isEn ? 'Write ingredients, amounts and how much you ate…' : 'Malzemeleri, miktarları ve ne kadar yediğini yaz…'}
                    className="w-full resize-y rounded-xl border border-white/10 bg-black/25 p-3 text-sm text-white outline-none transition placeholder:text-white/35 focus:border-[var(--primary)]"
                  />
                  <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/15 px-3">
                    <span><span className="block text-sm font-semibold text-white">{isEn ? 'Use database references' : 'Veritabanı referanslarını kullan'}</span><span className="block text-xs text-white/45">{isEn ? 'Reads existing foods only; never saves a new food.' : 'Yalnızca mevcut besinleri okur; yeni besin kaydetmez.'}</span></span>
                    <input type="checkbox" checked={promptMealUseDatabase} onChange={(event) => setPromptMealUseDatabase(event.target.checked)} className="h-5 w-5 accent-[var(--primary)]" />
                  </label>
                  <button type="button" onClick={handlePromptMealCalculation} disabled={!promptMealText.trim()} className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-sm font-bold text-black transition hover:bg-[var(--primary-hover)] disabled:cursor-not-allowed disabled:opacity-45"><Sparkles size={16} />{isEn ? 'Calculate with AI' : 'AI ile hesapla'}</button>
                </section>
              )}

              {searchStep === 'prompt_result' && promptMealResult && (
                <section className="mt-2 flex flex-col gap-3 rounded-2xl border border-[var(--primary)]/25 bg-[var(--primary)]/[0.06] p-4 animate-fade-in">
                  <div className="flex items-start justify-between gap-3"><div><h3 className="flex items-center gap-2 text-sm font-bold text-white"><Sparkles size={17} className="text-[var(--primary)]" />{isEn ? 'AI day summary' : 'AI günlük özeti'}</h3><p className="mt-1 text-xs text-white/65">{isEn ? 'Unlabelled foods were assigned to Snack. Remove anything before saving.' : 'Zamanı belirtilmeyen ürünler Ara Öğün’e atandı. Kaydetmeden önce istemediklerini çıkar.'}</p></div><button type="button" onClick={handleClearSelection} className="flex min-h-11 min-w-11 items-center justify-center rounded-xl text-white/55 hover:bg-white/10"><X size={17} /></button></div>
                  <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
                    {promptMealResult.items.map((item, index) => {
                      const mealLabel = item.meal_type === 'breakfast' ? (isEn ? 'Breakfast' : 'Kahvaltı') : item.meal_type === 'lunch' ? (isEn ? 'Lunch' : 'Öğle') : item.meal_type === 'dinner' ? (isEn ? 'Dinner' : 'Akşam') : (isEn ? 'Snack' : 'Ara Öğün');
                      return <article key={`${item.food_name}-${index}`} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/20 p-3"><div className="min-w-0"><p className="truncate text-sm font-bold text-white">{item.food_name}</p><p className="mt-0.5 text-xs text-white/50">{mealLabel} · {item.serving_description}</p><p className="mt-1 text-xs text-white">{item.calculated.calories} kcal · P {item.calculated.protein_g}g · K {item.calculated.carbs_g}g · Y {item.calculated.fat_g}g</p></div><button type="button" aria-label={isEn ? 'Remove food' : 'Ürünü çıkar'} onClick={() => setPromptMealResult({ items: promptMealResult.items.filter((_, itemIndex) => itemIndex !== index) })} className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl text-red-300 hover:bg-red-500/10"><Trash2 size={16} /></button></article>;
                    })}
                  </div>
                  <button type="button" onClick={handlePromptMealAddAll} disabled={isPromptMealSaving || promptMealResult.items.length === 0} className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-sm font-bold text-black transition hover:bg-[var(--primary-hover)] disabled:cursor-not-allowed disabled:opacity-45">{isPromptMealSaving ? <Loader2 size={17} className="animate-spin" /> : <Check size={17} />}{isEn ? 'Add all to meals' : 'Tümünü öğünlere ekle'}</button>
                </section>
              )}

              {/* AI Ekleme Formu */}
              {searchStep === 'gemini_form' && (
                <div className="flex flex-col gap-3 p-4 bg-[rgba(139,92,246,0.05)] border border-[rgba(139,92,246,0.2)] rounded-2xl animate-fade-in">
                  <div className="flex items-center gap-2 mb-1">
                    <Sparkles size={16} className="text-[var(--primary)]" />
                    <span className="text-[13px] font-semibold text-white">{isEn ? "Find Nutrition with AI" : "AI ile Besin Değeri Bul"}</span>
                  </div>
                  
                  <div className="flex flex-col gap-2">
                    <input
                      type="text"
                      value={searchQuery}
                      readOnly
                      className="bg-[rgba(255,255,255,0.05)] border border-[rgba(255,255,255,0.1)] rounded-xl py-2 px-3 text-sm text-[var(--on-surface-variant)] focus:outline-none cursor-not-allowed"
                    />
                    <div className="flex gap-2">
                      <select
                        value={unitType}
                        onChange={(e) => setUnitType(e.target.value as any)}
                        className="flex-1 bg-[#1A1A26] border border-[rgba(255,255,255,0.1)] rounded-xl py-2 px-3 text-sm text-white focus:outline-none focus:border-[var(--primary)] transition-all cursor-pointer"
                      >
                        {['gram', 'adet', 'kase', 'bardak', 'tabak', 'çay kaşığı', 'tatlı kaşığı', 'çorba kaşığı', 'yemek kaşığı'].map(u => (
                          <option key={u} value={u} className="bg-[#1A1A26]">{u}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleGeminiSearch}
                    className="w-full mt-2 py-2.5 bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-black text-sm font-semibold rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Sparkles size={16} /> {isEn ? "Calculate with AI" : "AI ile Hesapla"}
                  </button>
                </div>
              )}

              {/* Manuel Ekleme Formu */}
              {searchStep === 'manual_form' && (
                <div className="flex flex-col gap-3 p-4 bg-[rgba(255,255,255,0.03)] border border-[rgba(255,255,255,0.08)] rounded-2xl animate-fade-in">
                  <div className="flex items-center gap-2 mb-1">
                    <PenTool size={16} className="text-emerald-400 shrink-0" />
                    <span className="text-[13px] font-semibold text-white">{isEn ? "Add Food Manually" : "Yemeği Manuel Olarak Ekle"}</span>
                  </div>

                  <select
                    value={ocrProvider}
                    onChange={(event) => setOcrProvider(event.target.value as 'gemini' | 'mistral')}
                    disabled={isOcrLoading}
                    className="min-h-[44px] w-full rounded-xl border border-[rgba(255,255,255,0.1)] bg-[#1A1A26] px-3 text-sm text-white disabled:opacity-60"
                    aria-label="OCR sağlayıcısı"
                  >
                    <option value="gemini">Gemini Vision ({isEn ? "Recommended" : "Önerilen"})</option>
                    <option value="mistral">Mistral OCR</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    disabled={isOcrLoading}
                    className="min-h-[48px] w-full rounded-xl border border-[rgba(142,193,59,0.35)] bg-[rgba(142,193,59,0.08)] px-3 py-2.5 text-sm font-semibold text-[var(--primary)] transition-colors hover:bg-[rgba(142,193,59,0.14)] disabled:cursor-wait disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
                    aria-label={t('forms.foodLabelOcr')}
                  >
                    {isOcrLoading ? <Loader2 size={17} className="animate-spin" /> : <Camera size={17} />}
                    {isOcrLoading ? t('forms.foodLabelOcrReading') : `${ocrProvider === 'gemini' ? 'Gemini Vision' : 'Mistral OCR'} ${isEn ? 'Scan' : 'ile oku'}`}
                  </button>
                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    disabled={isOcrLoading}
                    className="min-h-[48px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/[0.09] disabled:cursor-wait disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <ImagePlus size={17} /> {isEn ? 'Choose from gallery' : 'Galeriden seç'}
                  </button>
                  <span className="text-center text-[11px] text-[var(--on-surface-variant)]">{t('forms.foodLabelOcrHint')}</span>
                  
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={searchQuery}
                      readOnly
                      className="bg-[rgba(255,255,255,0.05)] border border-[rgba(255,255,255,0.1)] rounded-xl py-2 px-3 text-sm text-[var(--on-surface-variant)] focus:outline-none cursor-not-allowed"
                    />
                    <input
                      type="text"
                      value={manualBrand}
                      onChange={e => setManualBrand(e.target.value)}
                      placeholder={isEn ? "Brand (Optional)" : "Marka (İsteğe bağlı)"}
                      className="bg-[#1A1A26] border border-[rgba(255,255,255,0.1)] rounded-xl py-2 px-3 text-sm text-white focus:outline-none focus:border-[var(--primary)] transition-all"
                    />
                  </div>

                  <div className="flex gap-2">
                    <select
                      value={unitType}
                      onChange={(e) => setUnitType(e.target.value as any)}
                      className="flex-1 bg-[#1A1A26] border border-[rgba(255,255,255,0.1)] rounded-xl py-2 px-3 text-sm text-white focus:outline-none focus:border-[var(--primary)] transition-all cursor-pointer"
                    >
                      {['gram', 'adet', 'kase', 'bardak', 'tabak', 'çay kaşığı', 'tatlı kaşığı', 'çorba kaşığı', 'yemek kaşığı'].map(u => (
                        <option key={u} value={u} className="bg-[#1A1A26]">{u}</option>
                      ))}
                    </select>
                    <div className="py-2 px-3 text-xs text-[var(--on-surface-variant)] flex items-center bg-[rgba(255,255,255,0.03)] rounded-xl border border-[rgba(255,255,255,0.05)]">
                      {isEn ? `Enter values for ${unitType === 'gram' ? '100g' : `1 ${unitType}`}` : `Değerleri ${unitType === 'gram' ? '100g' : `1 ${unitType}`} için girin`}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mt-1">
                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] text-orange-400 font-semibold pl-1">{isEn ? "Calories" : "Kalori"}</label>
                      <input type="number" min="0" step="0.1" value={manualCalories} onChange={e => { setManualCalories(e.target.value); if (isOcrReady) setCalories(e.target.value); }} placeholder="0" className="w-full bg-[#1A1A26] border border-orange-500/30 rounded-xl py-2 px-2 text-sm text-white focus:outline-none focus:border-orange-500" />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] text-blue-400 font-semibold pl-1">{isEn ? "Carbs (g)" : "Karb (g)"}</label>
                      <input type="number" min="0" step="0.1" value={manualCarbs} onChange={e => { setManualCarbs(e.target.value); if (isOcrReady) setCarbs(e.target.value); }} placeholder="0" className="w-full bg-[#1A1A26] border border-blue-500/30 rounded-xl py-2 px-2 text-sm text-white focus:outline-none focus:border-blue-500" />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] text-green-400 font-semibold pl-1">{isEn ? "Protein (g)" : "Protein (g)"}</label>
                      <input type="number" min="0" step="0.1" value={manualProtein} onChange={e => { setManualProtein(e.target.value); if (isOcrReady) setProtein(e.target.value); }} placeholder="0" className="w-full bg-[#1A1A26] border border-green-500/30 rounded-xl py-2 px-2 text-sm text-white focus:outline-none focus:border-green-500" />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] text-yellow-400 font-semibold pl-1">{isEn ? "Fat (g)" : "Yağ (g)"}</label>
                      <input type="number" min="0" step="0.1" value={manualFat} onChange={e => { setManualFat(e.target.value); if (isOcrReady) setFat(e.target.value); }} placeholder="0" className="w-full bg-[#1A1A26] border border-yellow-500/30 rounded-xl py-2 px-2 text-sm text-white focus:outline-none focus:border-yellow-500" />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] text-pink-400 font-semibold pl-1">{isEn ? "Sugar (g)" : "Şeker (g)"}</label>
                      <input type="number" min="0" step="0.1" value={manualSugar} onChange={e => { setManualSugar(e.target.value); if (isOcrReady) setSugar(e.target.value); }} placeholder="0" className="w-full bg-[#1A1A26] border border-pink-500/30 rounded-xl py-2 px-2 text-sm text-white focus:outline-none focus:border-pink-500" />
                    </div>
                  </div>

                  {!isOcrReady ? (
                    <button
                      type="button"
                      onClick={handleManualSubmit}
                      disabled={!manualCalories || !manualProtein || !manualCarbs || !manualFat || !manualSugar}
                      className="w-full mt-2 py-2.5 bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-black text-sm font-semibold rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {isEn ? "Save to DB and Select" : "Veritabanına Kaydet ve Seç"}
                    </button>
                  ) : (
                    <div className="mt-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-center text-xs text-emerald-300">
                      {isEn ? "Check the values. Click 'Add to Meal' below to save." : "Değerleri kontrol et. Kaydetmek için aşağıdaki “Öğüne Ekle” düğmesine bas."}
                    </div>
                  )}
                </div>
              )}

              {/* Yükleniyor (Manuel/Gemini) */}
              {(searchStep === 'gemini_loading' || searchStep === 'manual_loading' || searchStep === 'prompt_loading') && (
                <div className="flex flex-col items-center gap-3 py-6 animate-fade-in">
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center ${searchStep === 'gemini_loading' || searchStep === 'prompt_loading' ? 'bg-[rgba(139,92,246,0.15)]' : 'bg-[rgba(var(--primary-rgb),0.15)]'}`}>
                    {searchStep === 'gemini_loading' || searchStep === 'prompt_loading' ? <Sparkles size={18} className="text-[var(--primary)] animate-pulse" /> : <Loader2 size={18} className="text-[var(--primary)] animate-spin" />}
                  </div>
                  <span className={`text-[13px] animate-pulse ${searchStep === 'gemini_loading' ? 'text-[var(--primary)]' : 'text-[var(--primary)]'}`}>
                    {searchStep === 'gemini_loading' || searchStep === 'prompt_loading' ? (isEn ? 'AI is calculating nutrition...' : 'AI besin değerlerini hesaplıyor...') : (isEn ? 'Saving to database...' : 'Veritabanına kaydediliyor...')}
                  </span>
                </div>
              )}
            </div>
          ) : (
            /* ── SEÇİLEN YEMEK + MİKTAR ── */
            <div className="flex flex-col gap-4 animate-fade-in">
              {/* Seçilen yemek başlığı */}
              <div className="flex items-center gap-3 p-3 bg-[rgba(255,255,255,0.04)] rounded-2xl border border-[rgba(255,255,255,0.08)]">
                <div className="flex-1 min-w-0">
                  <div className="text-[14px] font-semibold text-white truncate flex items-center gap-1.5 flex-wrap">
                    {selectedFood.is_custom && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[var(--primary)]/15 text-[var(--primary)] border border-[var(--primary)]/30 shrink-0">
                        {isEn ? "Custom" : "Özelim"}
                      </span>
                    )}
                    <span className="truncate">{selectedFood.name}</span>
                    {selectedFood.brand_name && (
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[var(--primary)]/15 text-[var(--primary)] border border-[var(--primary)]/20 shrink-0">
                        {selectedFood.brand_name}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[var(--primary)] mt-0.5">
                    {geminiResult ? (isEn ? `AI estimate${geminiResult.provider ? `: ${geminiResult.provider}` : ''}. Check values.` : `AI tahmini${geminiResult.provider ? `: ${geminiResult.provider}` : ''}. Değerleri kontrol edin.`) : (isEn ? 'From Database (Verified)' : 'Veritabanından (Doğrulanmış)')}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleClearSelection}
                  className="w-7 h-7 rounded-full bg-[rgba(255,255,255,0.06)] flex items-center justify-center hover:bg-[rgba(255,255,255,0.12)] transition-colors text-[var(--on-surface-variant)] cursor-pointer"
                >
                  <X size={14} />
                </button>
              </div>

              {/* Porsiyon & Ölçü Birimi Seçici (FatSecret Tarzı Modern Tasarım) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {/* Ölçü Birimi / Porsiyon Özel Dropdown */}
                <div className="flex flex-col gap-1.5 relative" ref={portionSelectRef}>
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] text-[var(--on-surface-variant)] uppercase tracking-wider font-semibold flex items-center gap-1.5">
                      <Scale size={13} className="text-[var(--primary)]" />
                      {isEn ? "Serving Unit / Portion" : "Ölçü Birimi / Porsiyon"}
                    </label>
                    {availablePortions[selectedPortionIdx] && (
                      <span className="text-[11px] text-[var(--primary)] font-medium">
                        {availablePortions[selectedPortionIdx].isRawGram
                          ? (isEn ? 'Custom Grams' : 'Serbest Gram')
                          : selectedFood && selectedFood.unit_type !== 'gram'
                            // Unit-based foods (adet, dilim...): the weight is a count of units, not grams.
                            ? `${availablePortions[selectedPortionIdx].gram_weight} ${selectedFood.unit_type}`
                            : `${availablePortions[selectedPortionIdx].gram_weight}g / ${isEn ? 'unit' : 'birim'}`}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsPortionMenuOpen(!isPortionMenuOpen)}
                    className={`w-full min-h-[48px] bg-[#14141E] border rounded-xl py-2.5 px-3.5 text-left flex items-center justify-between gap-2.5 transition-all outline-none cursor-pointer ${
                      isPortionMenuOpen
                        ? 'border-[var(--primary)] ring-1 ring-[var(--primary)]/30 bg-[#191926]'
                        : 'border-[rgba(255,255,255,0.1)] hover:border-[rgba(255,255,255,0.2)] hover:bg-[#181826]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-[rgba(var(--primary-rgb),0.12)] border border-[rgba(var(--primary-rgb),0.2)] flex items-center justify-center shrink-0">
                        {getPortionIcon(availablePortions[selectedPortionIdx]?.name || '', availablePortions[selectedPortionIdx]?.isRawGram)}
                      </div>
                      <span className="text-[14px] font-bold text-white truncate">
                        {portionLabel(availablePortions[selectedPortionIdx], isEn) || (isEn ? 'Select Portion' : 'Ölçü Seçin')}
                      </span>
                    </div>
                    <ChevronDown
                      size={17}
                      className={`text-[var(--on-surface-variant)] shrink-0 transition-transform duration-200 ${
                        isPortionMenuOpen ? 'rotate-180 text-[var(--primary)]' : ''
                      }`}
                    />
                  </button>

                  {/* Açılır Menü */}
                  {isPortionMenuOpen && (
                    <div className="absolute top-[calc(100%+6px)] left-0 right-0 z-50 bg-[#161624] border border-[rgba(255,255,255,0.12)] rounded-2xl shadow-2xl backdrop-blur-xl p-1.5 max-h-64 overflow-y-auto space-y-1 animate-fade-in">
                      <div className="px-2.5 py-1 text-[10px] uppercase tracking-wider font-semibold text-[var(--on-surface-variant)]">
                        {isEn ? `Available Portions (${availablePortions.length})` : `Kullanılabilir Porsiyonlar (${availablePortions.length})`}
                      </div>
                      {availablePortions.map((opt, i) => {
                        const isSelected = i === selectedPortionIdx;
                        return (
                          <button
                            key={i}
                            type="button"
                            onClick={() => {
                              setSelectedPortionIdx(i);
                              setIsPortionMenuOpen(false);
                              setAmount(opt.isRawGram ? '100' : '1');
                            }}
                            className={`w-full px-3 py-2.5 rounded-xl text-left flex items-center justify-between gap-2 transition-all cursor-pointer ${
                              isSelected
                                ? 'bg-[rgba(var(--primary-rgb),0.15)] text-[var(--primary)] border border-[rgba(var(--primary-rgb),0.3)] font-bold'
                                : 'hover:bg-[rgba(255,255,255,0.06)] text-white/90 border border-transparent font-medium'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              {getPortionIcon(opt.name, opt.isRawGram)}
                              <span className="text-[13px] truncate">{portionLabel(opt, isEn)}</span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {!opt.isRawGram && selectedFood && (
                                <span className={`text-[11px] tabular-nums ${isSelected ? 'text-[var(--primary)]' : 'text-white/55'}`}>
                                  {selectedFood.unit_type === 'gram' ? `${opt.gram_weight} g · ` : ''}
                                  {Math.round(selectedFood.per_unit.calories * opt.gram_weight)} kcal
                                </span>
                              )}
                              {isSelected && <Check size={14} className="text-[var(--primary)]" />}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Miktar Girişi */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] text-[var(--on-surface-variant)] uppercase tracking-wider font-semibold flex items-center gap-1.5">
                      <Utensils size={13} className="text-[var(--primary)]" />
                      <span>{availablePortions[selectedPortionIdx]?.isRawGram ? (isEn ? 'Amount (Grams)' : 'Miktar (Gram)') : (isEn ? 'Quantity / Multiplier' : 'Miktar / Çarpan')}</span>
                    </label>
                    {availablePortions[selectedPortionIdx] && !availablePortions[selectedPortionIdx].isRawGram && (
                      <span className="text-[11px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                        {selectedFood && selectedFood.unit_type !== 'gram'
                          ? `= ${Math.round((parseFloat(amount) || 0) * availablePortions[selectedPortionIdx].gram_weight * 100) / 100} ${selectedFood.unit_type}`
                          : `≈ ${Math.round((parseFloat(amount) || 0) * availablePortions[selectedPortionIdx].gram_weight)}g`}
                      </span>
                    )}
                  </div>

                  <div className="relative">
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={amount}
                      onChange={e => setAmount(e.target.value)}
                      className="w-full min-h-[48px] bg-[#14141E] border border-[rgba(255,255,255,0.1)] hover:border-[rgba(255,255,255,0.2)] focus:border-[var(--primary)] focus:ring-1 focus:ring-[var(--primary)]/30 rounded-xl py-2.5 pl-3.5 pr-12 text-[16px] font-bold text-white focus:outline-none transition-all"
                    />
                    <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[12px] font-bold text-[var(--on-surface-variant)] pointer-events-none uppercase">
                      {availablePortions[selectedPortionIdx]?.isRawGram ? 'g' : (isEn ? 'pcs' : 'adet')}
                    </span>
                  </div>
                  {/* Quick amounts, like FatSecret: halves and doubles of a portion, round weights for grams */}
                  <div className="flex gap-1.5">
                    {(availablePortions[selectedPortionIdx]?.isRawGram ? ['50', '100', '150', '200'] : ['0.5', '1', '1.5', '2']).map(v => {
                      const active = parseFloat(amount) === parseFloat(v);
                      return (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setAmount(v)}
                          aria-pressed={active}
                          className={`flex-1 min-h-[36px] rounded-lg text-[13px] font-semibold tabular-nums border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[var(--primary)] text-black border-[var(--primary)]'
                              : 'bg-white/[0.03] text-white/80 border-white/10 hover:bg-white/[0.07]'
                          }`}
                        >
                          {v === '0.5' ? '½' : v === '1.5' ? '1½' : v}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Makro Önizleme */}
              {parseFloat(calories) > 0 && (
                <div className="p-4 bg-[rgba(255,255,255,0.03)] rounded-2xl border border-[rgba(255,255,255,0.06)] animate-fade-in">
                  {/* Kalori büyük gösterim */}
                  <div className="flex items-baseline gap-1.5 mb-3">
                    <span className="text-[28px] font-bold text-white">{nutrients.calories}</span>
                    <span className="text-[13px] text-[var(--on-surface-variant)]">kcal</span>
                  </div>

                  {/* Makro bar */}
                  <div className="flex rounded-full overflow-hidden h-2 mb-3 gap-0.5">
                    {nutrients.carbsPct > 0 && (
                      <div style={{ width: `${nutrients.carbsPct}%`, background: MACRO_COLORS.carbs }} className="rounded-full" />
                    )}
                    {nutrients.proteinPct > 0 && (
                      <div style={{ width: `${nutrients.proteinPct}%`, background: MACRO_COLORS.protein }} className="rounded-full" />
                    )}
                    {nutrients.fatPct > 0 && (
                      <div style={{ width: `${nutrients.fatPct}%`, background: MACRO_COLORS.fat }} className="rounded-full" />
                    )}
                  </div>

                  {/* Makro değerler */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      { label: isEn ? 'Carbs' : 'Karb', value: nutrients.carbs, pct: nutrients.carbsPct, color: MACRO_COLORS.carbs, bg: 'rgba(96,165,250,0.1)' },
                      { label: 'Protein', value: nutrients.protein, pct: nutrients.proteinPct, color: MACRO_COLORS.protein, bg: 'rgba(74,222,128,0.1)' },
                      { label: isEn ? 'Fat' : 'Yağ', value: nutrients.fat, pct: nutrients.fatPct, color: MACRO_COLORS.fat, bg: 'rgba(250,204,21,0.1)' },
                      { label: isEn ? 'Sugar' : 'Şeker', value: nutrients.sugar, pct: 0, color: MACRO_COLORS.sugar, bg: 'rgba(244,114,182,0.1)' }
                    ].map(m => (
                      <div key={m.label} className="flex flex-col items-center py-2 rounded-xl" style={{ background: m.bg }}>
                        <span className="text-[10px] uppercase tracking-wider font-semibold" style={{ color: m.color }}>{m.label}</span>
                        <span className="text-[15px] font-bold text-white mt-0.5">{m.value}g</span>
                        <span className="text-[10px]" style={{ color: m.color }}>%{m.pct}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* AI tarif tahminleri yalnızca günlük öğüne yazılır; favori/cache kaydı oluşturulmaz. */}
              {!geminiResult?.prompt && <button
                type="button"
                onClick={() => setSaveAsRecipe(!saveAsRecipe)}
                className={`flex items-center gap-2.5 py-2.5 px-3 rounded-xl transition-all text-[13px] font-medium border cursor-pointer ${
                  saveAsRecipe
                    ? 'bg-[rgba(var(--primary-rgb),0.12)] border-[var(--primary)] text-[var(--primary)]'
                    : 'bg-transparent border-[rgba(255,255,255,0.08)] text-[var(--on-surface-variant)] hover:border-[rgba(255,255,255,0.15)] hover:text-white'
                }`}
              >
                <div className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${saveAsRecipe ? 'bg-[var(--primary)] border-[var(--primary)]' : 'border-[rgba(255,255,255,0.3)]'}`}>
                  {saveAsRecipe && <Check size={10} className="text-black" />}
                </div>
                {isEn ? "Add to my favorites" : "Favorilerime ekle"}
              </button>}
            </div>
          )}
        </div>
      )}

      {/* ── MANUEL ÖĞÜN GİRİŞİ (DB'YE EKLEMEDEN DİREKT ÖĞÜNE) ── */}
      {activeTab === 'manual' && (
        <div className="flex flex-col gap-4 animate-fade-in">
          {/* Reassuring Info Banner */}
          <div className="flex items-center gap-2.5 p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs">
            <CheckCircle2 size={16} className="shrink-0 text-emerald-400" />
            <span className="leading-snug">
              {isEn
                ? "Choose whether this meal is also saved to your personal food database."
                : "Bu öğünün besin veritabanına da kaydedilip kaydedilmeyeceğini aşağıdan seçebilirsin."}
            </span>
          </div>

          {/* Yemek Adı */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] text-[var(--on-surface-variant)] uppercase tracking-wider font-semibold flex items-center justify-between">
              <span>{isEn ? "Food / Meal Name" : "Yemek / Öğün Adı"} *</span>
            </label>
            <div className="relative">
              <Utensils size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--on-surface-variant)]" />
              <input
                type="text"
                value={foodName}
                onChange={e => setFoodName(e.target.value)}
                placeholder={isEn ? "e.g. Chicken Rice, Toast, Home Stew..." : "Örn: Tavuklu Pilav, Tost, Ev Yemeği..."}
                required
                className="w-full bg-[#161622] border border-[rgba(255,255,255,0.1)] rounded-2xl py-3 pl-10 pr-3.5 text-sm text-white placeholder:text-[var(--on-surface-variant)] focus:outline-none focus:border-[var(--primary)] transition-all font-medium"
              />
            </div>
          </div>

          {/* Miktar & Birim ve Porsiyon Açıklaması */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label className="text-[11px] text-[var(--on-surface-variant)] uppercase tracking-wider font-semibold">
                {isEn ? "Quantity & Unit" : "Miktar & Birim"}
              </label>
              <div className="flex gap-2">
                <input
                  type="number"
                  min="0.1"
                  step="any"
                  value={quantity}
                  onChange={e => {
                    const q = e.target.value;
                    setQuantity(q);
                    setServingDescription(`${q} ${unitType}`);
                  }}
                  className="w-24 bg-[#161622] border border-[rgba(255,255,255,0.1)] rounded-xl py-2.5 px-3 text-sm text-white font-medium focus:outline-none focus:border-[var(--primary)]"
                />
                <select
                  value={unitType}
                  onChange={e => {
                    const u = e.target.value;
                    setUnitType(u as any);
                    setServingDescription(`${quantity || '1'} ${u}`);
                  }}
                  className="flex-1 bg-[#161622] border border-[rgba(255,255,255,0.1)] rounded-xl py-2.5 px-3 text-sm text-white font-medium focus:outline-none focus:border-[var(--primary)] cursor-pointer"
                >
                  {['porsiyon', 'gram', 'adet', 'tabak', 'kase', 'bardak', 'dilim', 'avuç', 'çay kaşığı', 'tatlı kaşığı', 'çorba kaşığı', 'yemek kaşığı'].map(u => (
                    <option key={u} value={u} className="bg-[#161622]">{u}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[11px] text-[var(--on-surface-variant)] uppercase tracking-wider font-semibold">
                {isEn ? "Serving Description (Optional)" : "Porsiyon Açıklaması (İsteğe bağlı)"}
              </label>
              <input
                type="text"
                value={servingDescription}
                onChange={e => setServingDescription(e.target.value)}
                placeholder={isEn ? "e.g. 1 plate, 1 portion" : "Örn: 1 tabak, 1 porsiyon"}
                className="w-full bg-[#161622] border border-[rgba(255,255,255,0.1)] rounded-xl py-2.5 px-3 text-sm text-white font-medium focus:outline-none focus:border-[var(--primary)]"
              />
            </div>
          </div>

          {/* Besin Değerleri (Kalori & Makrolar) */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <label className="text-[11px] text-[var(--on-surface-variant)] uppercase tracking-wider font-semibold">
                {isEn ? "Nutritional Values" : "Besin Değerleri"}
              </label>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => cameraInputRef.current?.click()} disabled={isOcrLoading} className="min-h-11 rounded-xl px-2 text-[11px] text-[var(--primary)] hover:bg-[var(--primary)]/10 font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50" aria-label={isEn ? 'Scan nutrition label with camera' : 'Kamerayla besin etiketi tara'}>
                  {isOcrLoading ? <Loader2 size={13} className="animate-spin" /> : <Camera size={13} />}
                  <span>{isOcrLoading ? (isEn ? 'Reading label...' : 'Etiket okunuyor...') : (isEn ? 'Scan' : 'Kamerayla tara')}</span>
                </button>
                <button type="button" onClick={() => galleryInputRef.current?.click()} disabled={isOcrLoading} className="min-h-11 rounded-xl px-2 text-[11px] text-white/75 hover:bg-white/10 font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50" aria-label={isEn ? 'Select nutrition label from gallery' : 'Galeriden besin etiketi seç'}>
                  <ImagePlus size={13} /> <span>{isEn ? 'Gallery' : 'Galeri'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <div className="flex flex-col gap-1 col-span-2 sm:col-span-1">
                <label className="text-[10px] text-orange-400 font-bold pl-1">{isEn ? "Calories (kcal)" : "Kalori (kcal)"} *</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={calories}
                  onChange={e => setCalories(e.target.value)}
                  placeholder="0"
                  required
                  className="w-full bg-[#161622] border border-orange-500/40 rounded-xl py-2.5 px-3 text-sm font-bold text-white focus:outline-none focus:border-orange-500"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[10px] text-blue-400 font-semibold pl-1">{isEn ? "Carbs (g)" : "Karb (g)"}</label>
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  value={carbs}
                  onChange={e => setCarbs(e.target.value)}
                  placeholder="0"
                  className="w-full bg-[#161622] border border-blue-500/30 rounded-xl py-2.5 px-3 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[10px] text-green-400 font-semibold pl-1">{isEn ? "Protein (g)" : "Protein (g)"}</label>
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  value={protein}
                  onChange={e => setProtein(e.target.value)}
                  placeholder="0"
                  className="w-full bg-[#161622] border border-green-500/30 rounded-xl py-2.5 px-3 text-sm text-white focus:outline-none focus:border-green-500"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[10px] text-yellow-400 font-semibold pl-1">{isEn ? "Fat (g)" : "Yağ (g)"}</label>
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  value={fat}
                  onChange={e => setFat(e.target.value)}
                  placeholder="0"
                  className="w-full bg-[#161622] border border-yellow-500/30 rounded-xl py-2.5 px-3 text-sm text-white focus:outline-none focus:border-yellow-500"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[10px] text-pink-400 font-semibold pl-1">{isEn ? "Sugar (g)" : "Şeker (g)"}</label>
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  value={sugar}
                  onChange={e => setSugar(e.target.value)}
                  placeholder="0"
                  className="w-full bg-[#161622] border border-pink-500/30 rounded-xl py-2.5 px-3 text-sm text-white focus:outline-none focus:border-pink-500"
                />
              </div>
            </div>
          </div>

          {/* Makro Dağılım Önizleme */}
          {(nutrients.calories > 0 || nutrients.protein > 0 || nutrients.carbs > 0 || nutrients.fat > 0) && (
            <div className="p-3 bg-[rgba(255,255,255,0.02)] rounded-xl border border-[rgba(255,255,255,0.06)] flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-white">{nutrients.calories} kcal</span>
                <div className="flex items-center gap-3 text-[11px]">
                  <span style={{ color: MACRO_COLORS.protein }}>P: {nutrients.protein}g (%{nutrients.proteinPct})</span>
                  <span style={{ color: MACRO_COLORS.carbs }}>K: {nutrients.carbs}g (%{nutrients.carbsPct})</span>
                  <span style={{ color: MACRO_COLORS.fat }}>Y: {nutrients.fat}g (%{nutrients.fatPct})</span>
                </div>
              </div>
              <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden flex">
                {nutrients.proteinPct > 0 && <div style={{ width: `${nutrients.proteinPct}%`, backgroundColor: MACRO_COLORS.protein }} />}
                {nutrients.carbsPct > 0 && <div style={{ width: `${nutrients.carbsPct}%`, backgroundColor: MACRO_COLORS.carbs }} />}
                {nutrients.fatPct > 0 && <div style={{ width: `${nutrients.fatPct}%`, backgroundColor: MACRO_COLORS.fat }} />}
              </div>
            </div>
          )}

          {/* İsteğe Bağlı Besin Veritabanı Kaydı */}
          <button
            type="button"
            onClick={() => setSaveManualFoodToDatabase(!saveManualFoodToDatabase)}
            className={`flex items-center gap-2.5 py-2.5 px-3 rounded-xl transition-all text-[13px] font-medium border cursor-pointer ${
              saveManualFoodToDatabase
                ? 'bg-[rgba(var(--primary-rgb),0.12)] border-[var(--primary)] text-[var(--primary)]'
                : 'bg-transparent border-[rgba(255,255,255,0.08)] text-[var(--on-surface-variant)] hover:border-[rgba(255,255,255,0.15)] hover:text-white'
            }`}
          >
            <div className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${saveManualFoodToDatabase ? 'bg-[var(--primary)] border-[var(--primary)]' : 'border-[rgba(255,255,255,0.3)]'}`}>
              {saveManualFoodToDatabase && <Check size={10} className="text-black" />}
            </div>
            <Database size={15} />
            <span>{isEn ? 'Also save to my food database' : 'Besin veritabanıma da kaydet'}</span>
          </button>

          {/* İsteğe Bağlı Favorilere Kaydetme */}
          <button
            type="button"
            onClick={() => setSaveAsRecipe(!saveAsRecipe)}
            className={`flex items-center gap-2.5 py-2.5 px-3 rounded-xl transition-all text-[13px] font-medium border cursor-pointer ${
              saveAsRecipe
                ? 'bg-[rgba(var(--primary-rgb),0.12)] border-[var(--primary)] text-[var(--primary)]'
                : 'bg-transparent border-[rgba(255,255,255,0.08)] text-[var(--on-surface-variant)] hover:border-[rgba(255,255,255,0.15)] hover:text-white'
            }`}
          >
            <div className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${saveAsRecipe ? 'bg-[var(--primary)] border-[var(--primary)]' : 'border-[rgba(255,255,255,0.3)]'}`}>
              {saveAsRecipe && <Check size={10} className="text-black" />}
            </div>
            {isEn ? "Also save to my favorites" : "Favorilerime / tariflerime de kaydet"}
          </button>
        </div>
      )}

      {activeTab === 'saved' && (
        /* ── KAYDEDİLENLER SEKMESI ── */
        <div className="flex flex-col gap-2.5">
          {isLoadingSaved ? (
            <div className="flex justify-center py-6"><LoadingSpinner size="sm" /></div>
          ) : savedFoods.length > 0 ? (
            savedFoods.map((recipe: Record<string, unknown>) => {
              const isSelected = selectedSavedFoods.includes(recipe.id as string);
              return (
                <div
                  key={recipe.id as string}
                  onClick={() => handleSavedRecipeClick(recipe)}
                  className={`p-3.5 flex items-center justify-between rounded-2xl cursor-pointer transition-all border ${
                    isSelected
                      ? 'bg-[rgba(var(--primary-rgb),0.12)] border-[var(--primary)]'
                      : 'bg-[rgba(255,255,255,0.03)] hover:bg-[rgba(255,255,255,0.05)] border-transparent hover:border-[rgba(255,255,255,0.08)]'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${isSelected ? 'bg-[var(--primary)] border-[var(--primary)]' : 'border-[rgba(255,255,255,0.2)]'}`}>
                      {isSelected && <Check size={12} className="text-black" />}
                    </div>
                    <div className="flex flex-col">
                      <span className="text-[13px] font-semibold text-white">{recipe.food_name as string}</span>
                      <span className="text-[11px] text-[var(--on-surface-variant)]">{recipe.serving_description as string || `${recipe.quantity}g`}</span>
                    </div>
                  </div>
                  <span className="text-[14px] font-bold text-[var(--primary)]">{recipe.calories as number} kcal</span>
                </div>
              );
            })
          ) : (
            <div className="flex flex-col items-center justify-center text-center text-[13px] text-[var(--on-surface-variant)] py-8">
              <BookmarkCheck size={36} className="text-[var(--on-surface-variant)]/40 mb-2.5" />
              {isEn ? (
                <>
                  No saved foods yet.
                  <br />You can check &quot;Add to my favorites&quot; when adding new meals.
                </>
              ) : (
                <>
                  Henüz kaydedilmiş yemeğiniz yok.
                  <br />Yeni öğün eklerken &quot;Favorilerime ekle&quot; seçeneğini işaretleyebilirsiniz.
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── AKSIYONLAR ── */}
      <div className="flex gap-3 mt-1">
        <button
          type="button"
          onClick={onClose}
          className={`flex-1 py-3.5 rounded-2xl text-[13px] font-semibold transition-all cursor-pointer ${
            addedCount > 0
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/30'
              : 'bg-[rgba(255,255,255,0.05)] hover:bg-[rgba(255,255,255,0.09)] text-white'
          }`}
        >
          {addedCount > 0 ? (isEn ? `Done (${addedCount} added)` : `Tamam (${addedCount} eklendi)`) : (isEn ? "Cancel" : "İptal")}
        </button>
        <button
          type="submit"
          disabled={
            isLoading
            || (activeTab === 'new' && ((!selectedFood && !isOcrReady) || !calories))
            || (activeTab === 'manual' && (!foodName.trim() || !calories))
            || (activeTab === 'saved' && selectedSavedFoods.length === 0)
          }
          className="flex-[2] py-3.5 rounded-2xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-black text-[13px] font-bold transition-colors flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          {isLoading
            ? <LoadingSpinner size="sm" />
            : activeTab === 'saved'
              ? (isEn ? `Add Selected (${selectedSavedFoods.length})` : `Seçilenleri Ekle (${selectedSavedFoods.length})`)
              : (isEn ? "Add to Meal" : "Öğüne Ekle")
          }
        </button>
      </div>
    </form>
  );
}
