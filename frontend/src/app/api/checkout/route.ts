import { NextResponse } from 'next/server';
import Stripe from 'stripe';

const stripeSecretKey = process.env.STRIPE_SECRET_KEY?.trim() || "";
const stripe = new Stripe(stripeSecretKey);

export async function POST(req: Request) {
  if (!stripeSecretKey) {
    return NextResponse.json({ error: 'Stripe secret key is not configured.' }, { status: 500 });
  }
  try {
    const { bookingId, venueName, amount } = await req.json();

    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      line_items: [
        {
          price_data: {
            currency: 'inr',
            product_data: {
              name: venueName || 'Venue Booking',
            },
            unit_amount: Math.round((amount || 10000) * 100), // Amount in paise
          },
          quantity: 1,
        },
      ],
      mode: 'payment',
      // ⚡ UPDATED: Passing booking_id in the URL so page.tsx can verify it!
      success_url: `http://localhost:3000/dashboard?payment=success&booking_id=${bookingId}`,
      cancel_url: 'http://localhost:3000/dashboard?payment=cancelled',
      metadata: {
        bookingId: String(bookingId),
      },
    });

    return NextResponse.json({ url: session.url });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}