import { renderHook } from '@testing-library/react-native';
import { useMounted } from '@/utils/useMounted';
it('invalidates callbacks retained by asynchronous work on unmount', async () => {
 const { result, unmount } = await renderHook(useMounted);
 const stillMounted = result.current;
 expect(stillMounted()).toBe(true);
 await unmount();
 expect(stillMounted()).toBe(false);
});
