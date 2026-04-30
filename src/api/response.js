export function success({ message = 'Operation successful', data = {}, meta }) {
  return JSON.stringify({
    status: true,
    message,
    data,
    meta
  });
}

export function failure({ message = 'An unexpected error occurred', errors = [], meta }) {
  return JSON.stringify({
    status: false,
    message,
    errors,
    meta
  });
}
