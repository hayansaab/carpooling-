import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Lock, ShieldAlert } from 'lucide-react';
import { api } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { Item, ItemCategory, ItemCondition, ItemForm } from '../types';
import { parseMoney } from '../utils/pricing';
import ItemCard, { CATEGORIES, CATEGORY_ICONS, CATEGORY_LABELS, CONDITIONS, CONDITION_LABELS } from '../components/ItemCard';
import PhotoPicker from '../components/PhotoPicker';
import { Alert, EmptyState, MoneyInput, PageHeader, Spinner } from '../components/ui';

interface PostItemPageProps {
  // When rendered in Marketplace's side panel
  embedded?: boolean;
  // Called after posting instead of opening the new item
  onPosted?: () => void;
  // Shows a Cancel button that hands the reset back to the parent
  onCancel?: () => void;
  // Starts the form on the category being browsed
  defaultCategory?: ItemCategory;
}

const MAX_DESCRIPTION = 2000;
const MAX_PRICE = 5000;

export default function PostItemPage({ embedded = false, onPosted, onCancel, defaultCategory }: PostItemPageProps = {}) {
  const { id } = useParams<{ id: string }>();
  const editing = Boolean(id) && !embedded;
  const navigate = useNavigate();
  const { user } = useAuth();
  const topRef = useRef<HTMLDivElement>(null);
  const inFlight = useRef(false);

  const [loadError, setLoadError] = useState('');
  const [isLoadingItem, setIsLoadingItem] = useState(editing);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  // Shown only after a submit attempt, so the form isn't red before it's touched.
  const [showErrors, setShowErrors] = useState(false);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ItemCategory | ''>(defaultCategory ?? '');
  const [condition, setCondition] = useState<ItemCondition>('GOOD');
  const [courseCode, setCourseCode] = useState('');
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [free, setFree] = useState(false);
  const [price, setPrice] = useState('');
  const [negotiable, setNegotiable] = useState(false);
  const [pickupArea, setPickupArea] = useState('');
  const [canDeliver, setCanDeliver] = useState(false);
  const [description, setDescription] = useState('');

  // The panel follows the category being browsed until someone picks one.
  useEffect(() => {
    if (!editing && defaultCategory) setCategory((c) => c || defaultCategory);
  }, [editing, defaultCategory]);

  // Editing starts from the saved item.
  useEffect(() => {
    if (!editing || !id) return;
    let cancelled = false;
    setIsLoadingItem(true);
    api
      .getItem(id)
      .then(({ item }) => {
        if (cancelled) return;
        if (!item.isOwner) {
          setLoadError('Only the person who posted this item can edit it.');
          return;
        }
        if (item.status === 'CANCELLED' || item.status === 'REMOVED') {
          setLoadError('This item has been taken down.');
          return;
        }
        setTitle(item.title);
        setCategory(item.category);
        setCondition(item.condition);
        setCourseCode(item.courseCode ?? '');
        setPhotoUrls(item.photoUrls);
        setFree(item.price === 0);
        setPrice(item.price === 0 ? '' : String(item.price));
        setNegotiable(item.negotiable);
        setPickupArea(item.pickupArea ?? '');
        setCanDeliver(item.canDeliver);
        setDescription(item.description);
      })
      .catch((err) => !cancelled && setLoadError(err instanceof Error ? err.message : 'Failed to load item'))
      .finally(() => !cancelled && setIsLoadingItem(false));
    return () => {
      cancelled = true;
    };
  }, [editing, id]);

  const priceValue = free ? 0 : parseMoney(price);
  const errors: string[] = [];
  if (title.trim().length < 3) errors.push('Give it a title of at least 3 characters.');
  if (!category) errors.push('Pick a category.');
  if (!free) {
    if (priceValue == null) errors.push('Add a price, or mark it free.');
    else if (Number.isNaN(priceValue) || !Number.isInteger(priceValue)) errors.push('Price must be a whole dollar amount, like 40.');
    else if (priceValue === 0) errors.push('For $0, check “Giving it away for free”.');
    else if (priceValue > MAX_PRICE) errors.push('That’s over $5,000. Marketplace is for everyday stuff.');
  }
  if (description.trim().length < 10) errors.push('Add a short description (10+ characters).');

  const isTextbook = category === 'TEXTBOOKS';
  const formData = (): ItemForm => ({
    title: title.trim(),
    description: description.trim(),
    category: category || 'OTHER',
    condition,
    price: priceValue != null && !Number.isNaN(priceValue) ? priceValue : 0,
    negotiable: free ? false : negotiable,
    courseCode: isTextbook ? courseCode.trim() || null : null,
    photoUrls,
    pickupArea: pickupArea.trim() || null,
    canDeliver,
  });

  const reset = () => {
    setTitle('');
    setCourseCode('');
    setPhotoUrls([]);
    setFree(false);
    setPrice('');
    setNegotiable(false);
    setDescription('');
    setShowErrors(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlight.current) return;
    if (errors.length > 0) {
      setShowErrors(true);
      return;
    }
    inFlight.current = true;
    setIsSaving(true);
    setError('');
    setNotice('');
    try {
      if (editing && id) {
        await api.updateItem(id, formData());
        navigate(`/marketplace/${id}`);
      } else {
        const { item } = await api.createItem(formData());
        if (onPosted) {
          reset();
          setNotice('Posted. It’s on the list now.');
          onPosted();
        } else {
          navigate(`/marketplace/${item.id}`);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save item');
      topRef.current?.scrollIntoView({ block: 'start' });
    } finally {
      inFlight.current = false;
      setIsSaving(false);
    }
  };

  if (isLoadingItem) {
    return (
      <div aria-hidden="true">
        <div className="skeleton mb-6 h-8 w-48" />
        <div className="card space-y-4 p-8">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-11 w-full" />
          ))}
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="mx-auto max-w-xl">
        <EmptyState
          icon={<Lock size={22} />}
          title="This item can’t be edited"
          action={
            <Link to="/marketplace" className="btn-primary">
              Back to marketplace
            </Link>
          }
        >
          {loadError}
        </EmptyState>
      </div>
    );
  }

  const pad = embedded ? 'p-5' : 'p-6 sm:p-8';
  const pairGrid = embedded ? 'grid gap-5' : 'grid gap-5 sm:grid-cols-2';
  const tileClass = (active: boolean) =>
    `flex min-h-[64px] flex-col items-center justify-center gap-1 rounded-control border px-1 py-2 text-xs font-semibold transition-colors duration-fast ${
      active
        ? 'border-whitman-fill bg-whitman-fill text-white shadow-sm'
        : 'border-line bg-surface text-ink-soft hover:border-whitman-blue hover:text-whitman-blue'
    }`;

  const preview: Item = {
    ...formData(),
    id: 'preview',
    sellerId: user?.id ?? '',
    title: title || 'Your item',
    status: 'ACTIVE',
    createdAt: new Date().toISOString(),
    seller: {
      id: user?.id ?? '',
      name: user?.name ?? 'You',
      avatarUrl: user?.avatarUrl,
      classYear: user?.classYear,
      isVerified: user?.isVerified ?? false,
    },
  };

  return (
    <div ref={topRef} className="scroll-mt-24">
      {!embedded && (
        <>
          {editing && (
            <Link
              to={`/marketplace/${id}`}
              className="-ml-2 mb-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-control px-2 font-semibold text-ink-soft transition-colors hover:text-whitman-blue"
            >
              <ArrowLeft size={18} aria-hidden="true" />
              Back to item
            </Link>
          )}
          <PageHeader
            title={editing ? 'Edit item' : 'Sell something'}
            description={editing ? 'Changes show up right away.' : 'Post it and students can make an offer.'}
          />
        </>
      )}

      {error && (
        <Alert className="mb-6" onDismiss={() => setError('')}>
          {error}
        </Alert>
      )}
      {notice && (
        <Alert tone="success" className="mb-6" onDismiss={() => setNotice('')}>
          {notice}
        </Alert>
      )}

      <div className={embedded ? '' : 'grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_300px]'}>
        <form onSubmit={handleSubmit} className="card divide-y divide-line" aria-busy={isSaving} noValidate>
          <section className={`space-y-5 ${pad}`} aria-labelledby="item-heading">
            <h2 id="item-heading" className="text-subhead">
              The item
            </h2>
            <div>
              <label className="label" htmlFor="item-title">
                Title
              </label>
              <input
                id="item-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="input"
                maxLength={80}
                placeholder="IKEA desk, barely used"
                required
              />
            </div>
            <fieldset>
              <legend className="label">Category</legend>
              <div
                className={`grid gap-2 ${embedded ? 'grid-cols-3' : 'grid-cols-3 sm:grid-cols-5'} ${
                  showErrors && !category ? 'rounded-control ring-2 ring-red-300 ring-offset-2' : ''
                }`}
              >
                {CATEGORIES.map((c) => {
                  const Icon = CATEGORY_ICONS[c];
                  return (
                    <button key={c} type="button" onClick={() => setCategory(c)} aria-pressed={category === c} className={tileClass(category === c)}>
                      <Icon size={20} aria-hidden="true" />
                      {CATEGORY_LABELS[c]}
                    </button>
                  );
                })}
              </div>
            </fieldset>
            <div className={pairGrid}>
              <div>
                <label className="label" htmlFor="item-condition">
                  Condition
                </label>
                <select
                  id="item-condition"
                  value={condition}
                  onChange={(e) => setCondition(e.target.value as ItemCondition)}
                  className="input"
                >
                  {CONDITIONS.map((c) => (
                    <option key={c} value={c}>
                      {CONDITION_LABELS[c]}
                    </option>
                  ))}
                </select>
              </div>
              {isTextbook && (
                <div>
                  <label className="label" htmlFor="item-course">
                    Course <span className="font-normal text-ink-soft">(optional)</span>
                  </label>
                  <input
                    id="item-course"
                    value={courseCode}
                    onChange={(e) => setCourseCode(e.target.value)}
                    className="input"
                    maxLength={20}
                    placeholder="BIOL 111"
                  />
                </div>
              )}
            </div>
          </section>

          <section className={`space-y-3 ${pad}`} aria-labelledby="photos-heading">
            <h2 id="photos-heading" className="text-subhead">
              Photos <span className="text-base font-normal text-ink-soft">(optional)</span>
            </h2>
            <PhotoPicker id="item-photos" photos={photoUrls} onChange={setPhotoUrls} describedBy="photos-hint" />
            <p id="photos-hint" className="hint">
              Up to 6. The first one is the cover.{photoUrls.length === 0 && ' Items with a photo get more offers.'}
            </p>
          </section>

          <section className={`space-y-5 ${pad}`} aria-labelledby="price-heading">
            <h2 id="price-heading" className="text-subhead">
              Price
            </h2>
            <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-ink">
              <input type="checkbox" checked={free} onChange={(e) => setFree(e.target.checked)} className="h-4 w-4 accent-whitman-blue" />
              Giving it away for free
            </label>
            {!free && (
              <div className={pairGrid}>
                <div>
                  <label className="label" htmlFor="item-price">
                    Asking price
                  </label>
                  <MoneyInput
                    id="item-price"
                    value={price}
                    onChange={setPrice}
                    placeholder="40"
                    invalid={showErrors && (priceValue == null || Number.isNaN(priceValue) || priceValue === 0)}
                  />
                </div>
                <div className="flex items-end pb-2.5">
                  <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-ink">
                    <input
                      type="checkbox"
                      checked={negotiable}
                      onChange={(e) => setNegotiable(e.target.checked)}
                      className="h-4 w-4 accent-whitman-blue"
                    />
                    Open to offers (OBO)
                  </label>
                </div>
              </div>
            )}
          </section>

          <section className={`space-y-5 ${pad}`} aria-labelledby="pickup-heading">
            <h2 id="pickup-heading" className="text-subhead">
              Pickup
            </h2>
            <div>
              <label className="label" htmlFor="item-pickup">
                General area <span className="font-normal text-ink-soft">(optional)</span>
              </label>
              <input
                id="item-pickup"
                value={pickupArea}
                onChange={(e) => setPickupArea(e.target.value)}
                className="input"
                maxLength={100}
                placeholder="Jewett, near Reid, off campus on Isaacs…"
                aria-describedby="pickup-hint"
              />
              <p id="pickup-hint" className="hint">
                Keep it general. Work out the exact spot once you accept someone.
              </p>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-ink">
              <input type="checkbox" checked={canDeliver} onChange={(e) => setCanDeliver(e.target.checked)} className="h-4 w-4 accent-whitman-blue" />
              I can drop it off on campus
            </label>
          </section>

          <section className={pad}>
            <label className="label" htmlFor="item-description">
              Description
            </label>
            <textarea
              id="item-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="input min-h-[120px] resize-y"
              placeholder="Size, age, any wear, why you’re selling…"
              maxLength={MAX_DESCRIPTION}
              aria-describedby="item-description-count"
              required
            />
            <p id="item-description-count" className="hint text-right">
              {description.length}/{MAX_DESCRIPTION}
            </p>
          </section>

          <div className={`space-y-4 ${pad}`}>
            <p className="flex items-start gap-2 text-sm text-ink-soft">
              <ShieldAlert size={16} className="mt-0.5 shrink-0 text-amber-700" aria-hidden="true" />
              <span>
                No weapons, alcohol, vapes, drugs, prescriptions, stolen or counterfeit goods, animals, coursework or exam
                materials, college property, or tickets above face value. Listings that break these rules are removed.
              </span>
            </p>
            {showErrors && errors.length > 0 && (
              <Alert>
                <ul className="space-y-1">
                  {errors.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              </Alert>
            )}
            <div className={`flex gap-3 ${embedded ? '' : 'sm:justify-end'}`}>
              {onCancel && (
                <button type="button" onClick={onCancel} disabled={isSaving} className="btn-secondary flex-1 sm:flex-none">
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={isSaving}
                data-loading={isSaving || undefined}
                className="btn-primary flex-1 sm:min-w-[160px] sm:flex-none"
              >
                {isSaving ? (
                  <>
                    <Spinner />
                    {editing ? 'Saving…' : 'Posting…'}
                  </>
                ) : editing ? (
                  'Save changes'
                ) : free ? (
                  'Post for free'
                ) : (
                  'Post item'
                )}
              </button>
            </div>
          </div>
        </form>

        {/* Live preview of the card other students will see */}
        {!embedded && (
          <aside className="hidden lg:sticky lg:top-24 lg:block" aria-label="Preview">
            <p className="mb-3 text-sm font-semibold text-ink-soft">Preview</p>
            <ItemCard item={preview} preview />
          </aside>
        )}
      </div>
    </div>
  );
}
