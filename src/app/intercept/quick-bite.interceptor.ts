import { HttpInterceptorFn } from '@angular/common/http';

export const quickBiteInterceptor: HttpInterceptorFn = (req, next) => {
  return next(req);
};
