/** `useFinishCamera`가 여는 숨은 카메라 입력. 카메라가 떠 있는 동안 화면에서 사라지면 안 된다 */
export function FinishCameraInput({
  attach,
  onChange,
}: {
  attach: React.RefCallback<HTMLInputElement>;
  onChange: React.ChangeEventHandler<HTMLInputElement>;
}) {
  return (
    <input
      ref={attach}
      type="file"
      accept="image/*"
      capture="environment"
      className="hidden"
      data-finish-camera
      onChange={onChange}
    />
  );
}
