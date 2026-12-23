function setErrorBanner(err) {
  let msg = null;
  if (typeof err === "string") {
    msg = err;
  } else if (err instanceof Error) {
    msg = err.message;
  } else {
    throw new Error(`error setting error banner. invalid parameter ${err}`);
  }

  console.error(err);
  const errorBanner = document.getElementById("error");
  errorBanner.hidden = false;
  errorBanner.textContent = msg;
}

function hideErrorBanner() {
  const errorBanner = document.getElementById("error");
  errorBanner.hidden = true;
}
