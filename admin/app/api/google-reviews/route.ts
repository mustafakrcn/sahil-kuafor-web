import { NextResponse } from 'next/server';

const corsHeaders = {
  'Access-Control-Allow-Origin': process.env.ALLOWED_ORIGIN || '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export async function OPTIONS() {
  return NextResponse.json({}, { headers: corsHeaders });
}

interface NormalizedReview {
  authorName: string;
  authorPhoto: string;
  rating: number;
  text: string;
  relativeTime: string;
  publishTime: string;
}

function normalizeAndSortReviews(rawReviews: any[]): NormalizedReview[] {
  const mapped: NormalizedReview[] = (rawReviews ?? []).map((r) => {
    const text = (r.originalText?.text || r.text?.text || '').trim();
    return {
      authorName: r.authorAttribution?.displayName || 'Google Kullanıcısı',
      authorPhoto: r.authorAttribution?.photoUri || '',
      rating: typeof r.rating === 'number' ? r.rating : 5,
      text,
      relativeTime: r.relativePublishTimeDescription || 'Google Yorumu',
      publishTime: r.publishTime || '',
    };
  });

  // Olumlu yorumlar (4-5 yıldız) ve metni olanlar öncelikli
  const positiveWithText = mapped
    .filter((r) => r.rating >= 4 && r.text.length > 0)
    .sort((a, b) => {
      if (b.rating !== a.rating) return b.rating - a.rating;
      return b.publishTime.localeCompare(a.publishTime);
    });

  if (positiveWithText.length >= 3) {
    return positiveWithText.slice(0, 3);
  }

  // Eksik kalırsa diğer yüksek puanlı yorumlarla 3'e tamamla
  const remaining = mapped
    .filter((r) => !positiveWithText.includes(r))
    .sort((a, b) => b.rating - a.rating);

  return [...positiveWithText, ...remaining].slice(0, 3);
}

export async function GET() {
  const apiKey = process.env.GOOGLE_PLACES_API_KEY;
  const placeId = process.env.GOOGLE_PLACE_ID;

  if (!apiKey) {
    return NextResponse.json(
      { ok: false, fallback: true, reason: 'GOOGLE_PLACES_API_KEY not configured', reviews: [] },
      { headers: { ...corsHeaders, 'Cache-Control': 'no-store' } }
    );
  }

  try {
    let placeData: any = null;

    if (placeId) {
      const res = await fetch(
        `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?languageCode=tr`,
        {
          headers: {
            'X-Goog-Api-Key': apiKey,
            'X-Goog-FieldMask': 'id,displayName,rating,userRatingCount,reviews',
          },
          next: { revalidate: 21600 },
        }
      );
      if (res.ok) {
        placeData = await res.json();
      }
    } else {
      const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': 'places.id,places.displayName,places.rating,places.userRatingCount,places.reviews',
        },
        body: JSON.stringify({
          textQuery: 'Körfez Sahil Erkek Kuaförü Kocaeli',
          languageCode: 'tr',
          locationBias: {
            circle: {
              center: { latitude: 40.7506628, longitude: 29.7884575 },
              radius: 1500.0,
            },
          },
        }),
        next: { revalidate: 21600 },
      });
      if (res.ok) {
        const json = await res.json();
        placeData = json?.places?.[0] ?? null;
      }
    }

    if (!placeData || !Array.isArray(placeData.reviews)) {
      return NextResponse.json(
        { ok: false, fallback: true, reason: 'No place reviews found', reviews: [] },
        { headers: corsHeaders }
      );
    }

    const reviews = normalizeAndSortReviews(placeData.reviews);

    return NextResponse.json(
      {
        ok: true,
        placeName: placeData.displayName?.text || 'Sahil Erkek Kuaförü',
        rating: placeData.rating ?? 5,
        totalReviews: placeData.userRatingCount ?? reviews.length,
        reviews,
      },
      {
        headers: {
          ...corsHeaders,
          'Cache-Control': 'public, s-maxage=21600, stale-while-revalidate=43200',
        },
      }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Bilinmeyen hata';
    return NextResponse.json(
      { ok: false, fallback: true, reason: message, reviews: [] },
      { headers: corsHeaders }
    );
  }
}
