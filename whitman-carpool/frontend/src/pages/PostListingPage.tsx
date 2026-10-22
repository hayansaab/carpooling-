import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Lock } from 'lucide-react';
import { api } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { HousingType, Listing, ListingForm } from '../types';
import { LatLng, mapsEnabled, milesBetween, WHITMAN } from '../utils/mapbox';
import { parseMoney } from '../utils/pricing';
import { latestPostDate, TOO_FAR_AHEAD } from '../utils/format';
import PhotoPicker from '../components/PhotoPicker';
import PlaceInput from '../components/PlaceInput';
import ListingCard from '../components/ListingCard';
import { Alert, EmptyState, MoneyInput, PageHeader, Spinner } from '../components/ui';

const RouteMap = lazy(() => import('../components/RouteMap'));

interface PostListingPageProps {
  // When rendered in Housing's side panel
  embedded?: boolean;
  // Locks the form to one kind, e.g. a "looking for housing" post
  kind?: HousingType;
  // Called after posting instead of opening the new listing
  onPosted?: () => void;
  // Shows a Cancel button that hands the reset back to the parent
  onCancel?: () => void;
}

const MAX_DESCRIPTION = 3000;
const COUNTS = ['', '1', '2', '3', '4', '5', '6'];
const BATHS = ['', '1', '1.5', '2', '2.5', '3', '3.5', '4'];
const MAX_PHOTOS = 8;

export default function PostListingPage({ embedded = false, kind, onPosted, onCancel }: PostListingPageProps = {}) {
  const { id } = useParams<{ id: string }>();
  const editing = Boolean(id) && !embedded;
  const navigate = useNavigate();
  const { user } = useAuth();
  const today = new Date().toISOString().split('T')[0];
  const topRef = useRef<HTMLDivElement>(null);
  const inFlight = useRef(false);

  const [loadError, setLoadError] = useState('');
  const [isLoadingListing, setIsLoadingListing] = useState(editing);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  // Shown only after a submit attempt, so the form isn't red before it's touched.
  const [showErrors, setShowErrors] = useState(false);

  const [type, setType] = useState<HousingType>(kind ?? 'ROOM');
  const [title, setTitle] = useState('');
  const [address, setAddress] = useState('');
  const [place, setPlace] = useState<LatLng | null>(null);
  const [neighborhood, setNeighborhood] = useState('');
  const [availableFrom, setAvailableFrom] = useState('');
  const [availableTo, setAvailableTo] = useState('');
  const [rent, setRent] = useState('');
  const [utilitiesIncluded, setUtilitiesIncluded] = useState(false);
  const [roomsAvailable, setRoomsAvailable] = useState('1');
  const [bedrooms, setBedrooms] = useState('');
  const [bathrooms, setBathrooms] = useState('');
  const [furnished, setFurnished] = useState(false);
  const [petsAllowed, setPetsAllowed] = useState(false);
  const [description, setDescription] = useState('');
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);

  const wanted = type === 'ROOMMATE_WANTED';

  // Editing starts from the saved listing.
  useEffect(() => {
    if (!editing || !id) return;
    let cancelled = false;
    setIsLoadingListing(true);
    api
      .getListing(id)
      .then(({ listing }) => {
        if (cancelled) return;
        if (!listing.isOwner) {
          setLoadError('Only the person who posted this listing can edit it.');
          return;
        }
        setType(listing.type);
        setTitle(listing.title);
        setAddress(listing.address ?? '');
        setPlace(listing.lat != null && listing.lng != null ? { lat: listing.lat, lng: listing.lng } : null);
        setNeighborhood(listing.neighborhood ?? '');
        setAvailableFrom(listing.availableFrom.slice(0, 10));
        setAvailableTo(listing.availableTo?.slice(0, 10) ?? '');
        setRent(String(listing.rentMonthly));
        setUtilitiesIncluded(listing.utilitiesIncluded);
        setRoomsAvailable(String(listing.roomsAvailable));
        setBedrooms(listing.bedrooms != null ? String(listing.bedrooms) : '');
        setBathrooms(listing.bathrooms != null ? String(listing.bathrooms) : '');
        setFurnished(listing.furnished);
        setPetsAllowed(listing.petsAllowed);
        setDescription(listing.description);
        setPhotoUrls(listing.photoUrls);
      })
      .catch((err) => !cancelled && setLoadError(err instanceof Error ? err.message : 'Failed to load listing'))
      .finally(() => !cancelled && setIsLoadingListing(false));
    return () => {
      cancelled = true;
    };
  }, [editing, id]);

  const rentValue = parseMoney(rent);
  const errors: string[] = [];
  if (title.trim().length < 5) errors.push('Give it a title of at least 5 characters.');
  if (!availableFrom) errors.push(wanted ? 'Add when you need to move in.' : 'Add when it’s available from.');
  if (availableTo && availableFrom && availableTo <= availableFrom) errors.push('The end date must be after the start date.');
  if (type === 'SUBLET' && !availableTo) errors.push('Sublets need an end date.');
  if ((availableFrom && availableFrom > latestPostDate()) || (availableTo && availableTo > latestPostDate())) errors.push(TOO_FAR_AHEAD);
  if (rentValue == null) errors.push(wanted ? 'Add your monthly budget.' : 'Add the monthly rent.');
  else if (Number.isNaN(rentValue) || !Number.isInteger(rentValue)) errors.push('Rent must be a whole dollar amount, like 650.');
  else if (rentValue > 10000) errors.push('That rent looks too high. Enter the monthly amount per person.');
  if (description.trim().length < 20) errors.push('Write at least a couple of sentences in the description (20+ characters).');

  const distance = place ? Math.round(milesBetween(WHITMAN, place) * 10) / 10 : null;

  const formData = (): ListingForm => ({
    type,
    title: title.trim(),
    description: description.trim(),
    rentMonthly: rentValue ?? 0,
    utilitiesIncluded: wanted ? false : utilitiesIncluded,
    address: wanted ? null : address.trim() || null,
    neighborhood: neighborhood.trim() || null,
    lat: wanted ? null : place?.lat ?? null,
    lng: wanted ? null : place?.lng ?? null,
    availableFrom,
    availableTo: availableTo || null,
    bedrooms: wanted || !bedrooms ? null : Number(bedrooms),
    bathrooms: wanted || !bathrooms ? null : Number(bathrooms),
    roomsAvailable: wanted ? 1 : Number(roomsAvailable),
    furnished: wanted ? false : furnished,
    petsAllowed: wanted ? false : petsAllowed,
    photoUrls: wanted ? [] : photoUrls,
  });

  const reset = () => {
    setTitle('');
    setNeighborhood('');
    setAvailableFrom('');
    setAvailableTo('');
    setRent('');
    setDescription('');
    setPhotoUrls([]);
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
        await api.updateListing(id, formData());
        navigate(`/housing/${id}`);
      } else {
        const { listing } = await api.createListing(formData());
        if (onPosted) {
          reset();
          setNotice('Posted. It’s on the list now.');
          onPosted();
        } else {
          navigate(`/housing/${listing.id}`);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save listing');
      topRef.current?.scrollIntoView({ block: 'start' });
    } finally {
      inFlight.current = false;
      setIsSaving(false);
    }
  };

  if (isLoadingListing) {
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
          title="This listing can’t be edited"
          action={
            <Link to="/housing" className="btn-primary">
              Back to housing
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
  const segClass = (active: boolean) =>
    `flex min-h-[40px] flex-1 items-center justify-center rounded-control px-4 text-[0.9375rem] font-semibold transition-colors duration-fast ${
      active ? 'bg-whitman-fill text-white shadow-sm' : 'text-ink-soft hover:text-whitman-blue'
    }`;

  const preview: Listing = {
    ...formData(),
    id: 'preview',
    ownerId: user?.id ?? '',
    title: title || (wanted ? 'What you’re looking for' : 'Your listing title'),
    distanceMiles: wanted ? null : distance,
    status: 'ACTIVE',
    createdAt: new Date().toISOString(),
    rentMonthly: rentValue != null && !Number.isNaN(rentValue) ? rentValue : 0,
    owner: {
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
              to={`/housing/${id}`}
              className="-ml-2 mb-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-control px-2 font-semibold text-ink-soft transition-colors hover:text-whitman-blue"
            >
              <ArrowLeft size={18} aria-hidden="true" />
              Back to listing
            </Link>
          )}
          <PageHeader
            title={editing ? 'Edit listing' : 'List a place'}
            description={
              editing ? 'Changes show up right away.' : 'Post a room or sublet and students can ask about it.'
            }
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

      <div className={embedded ? '' : 'grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_320px]'}>
        <form onSubmit={handleSubmit} className="card divide-y divide-line" aria-busy={isSaving} noValidate>
          <section className={`space-y-5 ${pad}`} aria-labelledby="what-heading">
            <h2 id="what-heading" className="text-subhead">
              {wanted ? 'What you’re looking for' : 'The place'}
            </h2>
            {!kind && !editing && (
              <div role="group" aria-label="Kind of listing" className="flex rounded-[12px] border border-line bg-surface p-1">
                <button type="button" onClick={() => setType('ROOM')} aria-pressed={type === 'ROOM'} className={segClass(type === 'ROOM')}>
                  Room
                </button>
                <button type="button" onClick={() => setType('SUBLET')} aria-pressed={type === 'SUBLET'} className={segClass(type === 'SUBLET')}>
                  Sublet
                </button>
              </div>
            )}
            {!wanted && (
              <p className="-mt-2 text-sm text-ink-soft">
                {type === 'ROOM'
                  ? 'A room in a shared house or apartment, for a lease or open-ended.'
                  : 'Your place for a set stretch, like a semester or the summer.'}
              </p>
            )}
            <div>
              <label className="label" htmlFor="title">
                Title
              </label>
              <input
                id="title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="input"
                maxLength={100}
                placeholder={wanted ? 'Junior looking for a room for spring' : 'Sunny room near Ankeny Field'}
                required
              />
            </div>
          </section>

          <section className={`space-y-5 ${pad}`} aria-labelledby="where-heading">
            <h2 id="where-heading" className="text-subhead">
              Where
            </h2>
            {!wanted && (
              <>
                <PlaceInput
                  id="address"
                  label="Address"
                  value={address}
                  place={place}
                  onChange={(text, p) => {
                    setAddress(text);
                    setPlace(p);
                  }}
                  placeholder="Street address in Walla Walla"
                />
                <p className="-mt-3 flex items-start gap-1.5 text-sm text-ink-soft">
                  <Lock size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                  Only people you accept see the exact address. Everyone else sees the area and distance to campus.
                </p>
                {mapsEnabled && place && (
                  <Suspense fallback={<div className="h-56 rounded-control bg-primary-50" />}>
                    <RouteMap pin={place} className="h-56" />
                  </Suspense>
                )}
                {distance != null && (
                  <p className="text-sm font-semibold text-ink">About {distance} mi from campus</p>
                )}
              </>
            )}
            <div>
              <label className="label" htmlFor="neighborhood">
                {wanted ? 'Where you’d like to live' : 'Area'}{' '}
                <span className="font-normal text-ink-soft">(optional)</span>
              </label>
              <input
                id="neighborhood"
                value={neighborhood}
                onChange={(e) => setNeighborhood(e.target.value)}
                className="input"
                maxLength={100}
                placeholder={wanted ? 'Walking distance to campus' : 'Near Pioneer Park'}
              />
            </div>
          </section>

          <section className={`space-y-5 ${pad}`} aria-labelledby="when-heading">
            <h2 id="when-heading" className="text-subhead">
              When
            </h2>
            <div className={pairGrid}>
              <div>
                <label className="label" htmlFor="available-from">
                  {wanted ? 'Move in by' : 'Available from'}
                </label>
                <input
                  id="available-from"
                  type="date"
                  value={availableFrom}
                  min={editing ? undefined : today}
                  max={latestPostDate()}
                  onChange={(e) => setAvailableFrom(e.target.value)}
                  className="input"
                  required
                />
              </div>
              <div>
                <label className="label" htmlFor="available-to">
                  {wanted ? 'Through' : 'Until'}{' '}
                  {type !== 'SUBLET' && <span className="font-normal text-ink-soft">(optional)</span>}
                </label>
                <input
                  id="available-to"
                  type="date"
                  value={availableTo}
                  min={availableFrom || today}
                  max={latestPostDate()}
                  onChange={(e) => setAvailableTo(e.target.value)}
                  className="input"
                  required={type === 'SUBLET'}
                  aria-describedby="available-to-hint"
                />
                <p id="available-to-hint" className="hint">
                  {type === 'SUBLET' ? 'When the sublet ends.' : 'Leave blank if it’s open-ended.'}
                </p>
              </div>
            </div>
          </section>

          <section className={`space-y-5 ${pad}`} aria-labelledby="rent-heading">
            <h2 id="rent-heading" className="text-subhead">
              {wanted ? 'Budget' : 'Rent & space'}
            </h2>
            <div className={pairGrid}>
              <div>
                <label className="label" htmlFor="rent">
                  {wanted ? 'Monthly budget' : 'Monthly rent per person'}
                </label>
                <MoneyInput
                  id="rent"
                  value={rent}
                  onChange={setRent}
                  placeholder="650"
                  invalid={showErrors && (rentValue == null || Number.isNaN(rentValue))}
                />
              </div>
              {!wanted && (
                <div>
                  <label className="label" htmlFor="rooms">
                    Rooms available
                  </label>
                  <select id="rooms" value={roomsAvailable} onChange={(e) => setRoomsAvailable(e.target.value)} className="input">
                    {COUNTS.slice(1).map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
            {!wanted && (
              <>
                <div className={pairGrid}>
                  <div>
                    <label className="label" htmlFor="bedrooms">
                      Bedrooms in the unit <span className="font-normal text-ink-soft">(optional)</span>
                    </label>
                    <select id="bedrooms" value={bedrooms} onChange={(e) => setBedrooms(e.target.value)} className="input">
                      {COUNTS.map((n) => (
                        <option key={n} value={n}>
                          {n || 'Not saying'}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="label" htmlFor="bathrooms">
                      Bathrooms <span className="font-normal text-ink-soft">(optional)</span>
                    </label>
                    <select id="bathrooms" value={bathrooms} onChange={(e) => setBathrooms(e.target.value)} className="input">
                      {BATHS.map((n) => (
                        <option key={n} value={n}>
                          {n || 'Not saying'}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <fieldset>
                  <legend className="sr-only">Amenities</legend>
                  <div className="flex flex-wrap gap-x-6 gap-y-3">
                    {[
                      { label: 'Utilities included', checked: utilitiesIncluded, set: setUtilitiesIncluded },
                      { label: 'Furnished', checked: furnished, set: setFurnished },
                      { label: 'Pets OK', checked: petsAllowed, set: setPetsAllowed },
                    ].map(({ label, checked, set }) => (
                      <label key={label} className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-ink">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => set(e.target.checked)}
                          className="h-4 w-4 accent-whitman-blue"
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                </fieldset>
              </>
            )}
          </section>

          <section className={pad}>
            <label className="label" htmlFor="description">
              {wanted ? 'About you' : 'Description'}
            </label>
            <textarea
              id="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="input min-h-[130px] resize-y"
              placeholder={
                wanted
                  ? 'Year, schedule, what you’re like to live with, what you need…'
                  : 'Housemates, lease details, parking, what’s nearby…'
              }
              maxLength={MAX_DESCRIPTION}
              aria-describedby="description-count"
              required
            />
            <p id="description-count" className="hint text-right">
              {description.length}/{MAX_DESCRIPTION}
            </p>
          </section>

          {!wanted && (
            <section className={`space-y-3 ${pad}`} aria-labelledby="photos-heading">
              <h2 id="photos-heading" className="text-subhead">
                Photos <span className="text-base font-normal text-ink-soft">(optional)</span>
              </h2>
              <PhotoPicker
                id="listing-photos"
                photos={photoUrls}
                onChange={setPhotoUrls}
                max={MAX_PHOTOS}
                upload={(photo) => api.uploadListingPhoto(photo)}
                describedBy="listing-photos-hint"
              />
              <p id="listing-photos-hint" className="hint">
                Up to {MAX_PHOTOS}. The first one is the cover. Skip anything that shows the house number or street sign, since
                the exact address stays private until you accept someone.
              </p>
            </section>
          )}

          {showErrors && errors.length > 0 && (
            <div className={pad}>
              <Alert>
                <ul className="space-y-1">
                  {errors.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              </Alert>
            </div>
          )}

          <div className={`flex gap-3 ${pad} ${embedded ? '' : 'sm:justify-end'}`}>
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
              ) : wanted ? (
                'Post'
              ) : (
                'Post listing'
              )}
            </button>
          </div>
        </form>

        {/* Live preview of the card other students will see */}
        {!embedded && (
          <aside className="hidden lg:sticky lg:top-24 lg:block" aria-label="Preview">
            <p className="mb-3 text-sm font-semibold text-ink-soft">Preview</p>
            <ListingCard listing={preview} preview />
          </aside>
        )}
      </div>
    </div>
  );
}
