import { HttpTestingController, TestRequest } from '@angular/common/http/testing';

/** test helper: the promise-based client issues requests on a later microtask, wait until a matching one shows up */
export async function nextRequest(
  ctrl: HttpTestingController,
  match: (r: { method: string; url: string; urlWithParams: string }) => boolean,
): Promise<TestRequest> {
  for (let i = 0; i < 50; i++) {
    const found = ctrl.match((r) => match(r));
    if (found.length) return found[0];
    await new Promise((r) => setTimeout(r));
  }
  throw new Error('expected request never arrived');
}
