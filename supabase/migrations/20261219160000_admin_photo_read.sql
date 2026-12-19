-- 관리자가 사원 영수증을 검토할 때 사진을 볼 수 있게 한다. 쓰기·삭제는 여전히 본인 폴더만.
create policy "관리자 읽기" on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and public.is_admin());
