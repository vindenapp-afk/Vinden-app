// "Back" for in-app back, close and cancel buttons.
//
// `navigate(-1)` leaves the app when the screen was the first entry of the
// tab (a deep link opened in a new tab goes to about:blank). BrowserRouter
// stores the entry index in `history.state.idx`; when it is 0 there is no
// in-app page to return to, so go to `fallback` instead.
export function goBack(navigate, fallback = "/") {
  const idx = window.history.state?.idx;
  if (typeof idx === "number" && idx > 0) navigate(-1);
  else navigate(fallback, { replace: true });
}
