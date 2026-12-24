export function isNetworkFailure(error: unknown) {
  const reason = error as { name?: string; message?: string };
  return reason?.name === 'AbortError' || reason?.message === 'Network request failed';
}

export function isPermissionDenied(error: unknown) {
  const value = error as { code?: string; message?: string };
  return [value?.code, value?.message].some(
    text => typeof text === 'string' && /^permission[-_]denied\b/i.test(text),
  );
}

export function errorMessage(error: unknown): string {
  if (isNetworkFailure(error))
    return 'Kết nối bị gián đoạn. Kiểm tra mạng và tải lại dữ liệu.';
  if (isPermissionDenied(error))
    return 'Bạn không có quyền thao tác hoặc dữ liệu đang được sử dụng trong lịch hẹn.';
  const value = error as { code?: string; message?: string };
  switch (value?.code) {
    case 'auth/account-exists-with-different-credential':
      return 'Email đã có tài khoản. Hãy đăng nhập bằng phương thức trước đây.';
    case 'auth/operation-not-allowed':
      return 'Phương thức đăng nhập này chưa được bật trên Firebase.';
    case 'auth/invalid-email':
      return 'Địa chỉ email chưa đúng định dạng.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email hoặc mật khẩu chưa đúng.';
    case 'auth/email-already-in-use':
      return 'Email này đã có tài khoản.';
    case 'auth/weak-password':
      return 'Mật khẩu phải có ít nhất 6 ký tự.';
    case 'auth/too-many-requests':
      return 'Bạn đã thử quá nhiều lần. Vui lòng thử lại sau.';
    case 'auth/network-request-failed':
      return 'Không thể kết nối. Kiểm tra mạng rồi thử lại.';
    default:
      return value?.message || 'Có lỗi xảy ra. Vui lòng thử lại.';
  }
}
