# Fanfax License Server v2 — licencje + HWID ban

## Co dodano

- banowanie HWID niezależnie od licencji,
- ręczny ban HWID,
- unban HWID,
- przycisk `Ban HWID` przy licencji,
- informacja w panelu czy HWID jest zbanowany.

## Lokalnie

```bash
npm install
npm start
```

Panel:

```text
http://localhost:3000/admin?pass=admin123
```

## Jak działa HWID ban

Jeśli HWID jest zbanowany, endpoint `/api/verify` zawsze zwraca:

```json
{
  "valid": false,
  "reason": "HWID zbanowany"
}
```

To działa nawet jeśli user ma inną aktywną licencję.

## Jak przenieść online za darmo: Render

1. Załóż konto na Render.
2. Wrzuć ten folder na GitHub jako repo.
3. W Render kliknij `New` -> `Web Service`.
4. Połącz repo z GitHub.
5. Ustaw:
   - Build Command: `npm install`
   - Start Command: `npm start`
6. W Environment Variables dodaj:
   - `ADMIN_PASSWORD` = twoje_haslo
7. Deploy.
8. Dostaniesz publiczny URL, np.:
   `https://fanfax-license.onrender.com`
9. W modzie w `API URL` wpisujesz ten URL.

## Ważne o darmowym hostingu

Darmowe hostingi mogą usypiać aplikację. Pierwsze sprawdzenie licencji po dłuższej przerwie może trwać kilka sekund.
