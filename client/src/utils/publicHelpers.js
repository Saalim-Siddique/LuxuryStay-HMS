import { calcNights } from './formatters';

export const slugifyText = (value = '') =>
  String(value)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export const toIsoDate = (dateObj) => {
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const day = String(dateObj.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const TODAY_ISO = toIsoDate(new Date());

export const getDefaultStayDates = (offsetDays = 14, stayNights = 3) => {
  const start = new Date();
  start.setDate(start.getDate() + offsetDays);
  const end = new Date(start);
  end.setDate(end.getDate() + stayNights);
  return {
    checkIn: toIsoDate(start),
    checkOut: toIsoDate(end),
  };
};

export const formatHotelLocation = (hotel) => {
  if (!hotel?.address) return '';
  const { city, country } = hotel.address;
  return [city, country].filter(Boolean).join(', ');
};

export const formatFullAddress = (hotel) => {
  if (!hotel?.address) return '';
  const { street, city, postalCode, country } = hotel.address;
  return [street, [postalCode, city].filter(Boolean).join(' '), country].filter(Boolean).join(', ');
};

export const getImageUrl = (image) => {
  const value = typeof image === 'string' ? image : image?.url;
  const url = typeof value === 'string' ? value.trim() : '';
  if (!/^https:\/\/res\.cloudinary\.com\/[a-z0-9_-]+\/image\/upload\//i.test(url)) return '';
  if (/\/(?:demo-pk|demo-seed)(?:\/|$)/i.test(url)) return '';
  if (image?.provider && image.provider !== 'cloudinary') return '';
  return url;
};

const normalizeMediaGroup = (items, name) =>
  (Array.isArray(items) ? items : [])
    .map((image, idx) => {
      const url = getImageUrl(image);
      if (!url) return null;
      if (typeof image === 'string') {
        return { url, caption: name || `View ${idx + 1}`, alt: name || '' };
      }
      return {
        ...image,
        url,
        caption: image.caption || image.alt || name || `View ${idx + 1}`,
        alt: image.alt || name || '',
        isPrimary: Boolean(image.isPrimary),
        order: Number(image.order ?? idx),
      };
    })
    .filter(Boolean);

const firstAvailableMediaGroup = (groups, name) => {
  for (const group of groups) {
    const normalized = normalizeMediaGroup(group, name);
    if (normalized.length > 0) return normalized;
  }
  return [];
};

export const normalizePublicRoomType = (rt) => {
  if (!rt) return null;
  const id = String(rt.id || rt._id || '');
  const normalizedImages = firstAvailableMediaGroup(
    [rt.media, rt.images, rt.coverImage ? [rt.coverImage] : []],
    rt.name
  );

  const primary = normalizedImages.find((m) => m.isPrimary) || normalizedImages[0];

  return {
    ...rt,
    id,
    _id: rt._id || id,
    slug: rt.slug || slugifyText(rt.name) || id,
    category: rt.category || 'Suite & Room',
    tagline: rt.tagline || rt.description || '',
    view: rt.view || rt.bedConfiguration || 'Hotel View',
    coverImage: getImageUrl(rt.coverImage) || primary?.url || '',
    images: normalizedImages,
    amenities: Array.isArray(rt.amenities) ? rt.amenities : [],
  };
};

export const normalizePublicHotel = (hotel, roomTypes = [], reviewSummary = null) => {
  if (!hotel) return null;
  const id = String(hotel.id || hotel._id || '');
  const hotelRooms = roomTypes
    .filter((rt) => String(rt.hotelId) === id && rt.isActive !== false)
    .map(normalizePublicRoomType)
    .sort((a, b) => Number(a.displayOrder || 0) - Number(b.displayOrder || 0) || Number(a.basePrice || 0) - Number(b.basePrice || 0));

  const normalizedImages = firstAvailableMediaGroup(
    [hotel.media, hotel.images, hotel.coverImage ? [hotel.coverImage] : []],
    hotel.name
  );

  const primary = normalizedImages.find((m) => m.isPrimary) || normalizedImages[0];
  const coverImage = getImageUrl(hotel.coverImage) || primary?.url || '';

  return {
    ...hotel,
    id,
    _id: hotel._id || id,
    propertyType: hotel.propertyType || `${hotel.starRating || 5}-Star Hotel`,
    tagline: hotel.tagline || hotel.description || 'LuxuryStay Collection',
    coverImage,
    images: normalizedImages,
    amenities: Array.isArray(hotel.amenities) ? hotel.amenities : [],
    startingPrice:
      hotelRooms.length > 0
        ? Math.min(...hotelRooms.map((r) => Number(r.basePrice || 0)))
        : 0,
    roomTypeCount: hotelRooms.length,
    rooms: hotelRooms,
    reviewScore: reviewSummary?.averageRating ?? hotel.reviewScore ?? null,
    reviewCount: reviewSummary?.totalReviews ?? hotel.reviewCount ?? 0,
  };
};

export const getRoomPrimaryImage = (room) => {
  const first = room?.images?.[0];
  if (!first) return { url: '', caption: room?.name || 'Suite' };
  if (typeof first === 'string') {
    return { url: getImageUrl(first), caption: room?.name || 'Suite' };
  }
  return { url: getImageUrl(first) || '', caption: first.caption || room?.name || 'Suite' };
};

export const nightsCount = (checkIn, checkOut) => calcNights(checkIn, checkOut);
