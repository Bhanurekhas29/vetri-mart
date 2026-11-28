// The backend address. It comes from frontend/.env so it is easy to change when your Wi-Fi address changes.
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://192.168.1.5:8000/api/v1';

// The full admin website (Django admin) on Render. The "Full admin panel" row on the Admin screen opens this address.
// It is the live Render address on purpose, even when you test the app against your laptop.
// To point it somewhere else, set EXPO_PUBLIC_ADMIN_URL in frontend/.env.
export const ADMIN_URL = process.env.EXPO_PUBLIC_ADMIN_URL ?? 'https://vetrimart-api.onrender.com/admin/';
