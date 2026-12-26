ALTER TABLE public.rt_character_tag_styles
  DROP CONSTRAINT rt_character_tag_styles_bio_color_check,
  ADD CONSTRAINT rt_character_tag_styles_bio_color_check
  CHECK ((char_length(bio_color) <= 1000 AND (
  bio_color ~ '^#[0-9a-fA-F]{6}$'
  OR (
    bio_color ~* '^(repeating-)?(linear|radial|conic)-gradient[(][#a-z0-9.,%+[:space:]-]+[)]$'
    AND bio_color ~* '#[0-9a-f]{3}([0-9a-f]{3})?[^0-9a-f].*#[0-9a-f]{3}([0-9a-f]{3})?([^0-9a-f]|$)'
  )
)));
