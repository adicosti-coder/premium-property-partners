CREATE OR REPLACE FUNCTION public.admin_delete_wa_conversation(p_conversation_id uuid, p_confirm boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_messages integer;
  v_events integer;
  v_cancelled integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Doar administratorii pot șterge conversații.' USING ERRCODE = '42501';
  END IF;
  IF p_confirm IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Confirmarea explicită este obligatorie.' USING ERRCODE = '22023';
  END IF;
  PERFORM id FROM public.wa_conversations WHERE id = p_conversation_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Conversația nu mai există. Reîmprospătați lista.' USING ERRCODE = 'P0002';
  END IF;
  UPDATE public.wa_outbound_queue
    SET status = 'cancelled', last_error = 'admin_deleted_conversation', updated_at = now()
    WHERE conversation_id = p_conversation_id AND status IN ('pending', 'failed');
  GET DIAGNOSTICS v_cancelled = ROW_COUNT;
  DELETE FROM public.wa_messages WHERE conversation_id = p_conversation_id;
  GET DIAGNOSTICS v_messages = ROW_COUNT;
  DELETE FROM public.wa_transaction_events WHERE conversation_id = p_conversation_id;
  GET DIAGNOSTICS v_events = ROW_COUNT;
  DELETE FROM public.wa_conversations WHERE id = p_conversation_id;
  INSERT INTO public.admin_audit_log(actor_user_id, action, entity_type, entity_id, details)
    VALUES (auth.uid(), 'wa_delete_conversation', 'wa_conversation', p_conversation_id::text,
      jsonb_build_object('deleted_messages', v_messages, 'deleted_events', v_events, 'cancelled_queue_items', v_cancelled));
  RETURN jsonb_build_object('ok', true, 'conversation_id', p_conversation_id, 'deleted_messages', v_messages);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_delete_wa_conversation(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_wa_conversation(uuid, boolean) TO authenticated;
COMMENT ON FUNCTION public.admin_delete_wa_conversation(uuid, boolean) IS 'Admin-only, explicitly confirmed atomic WhatsApp conversation deletion; retains consent and send evidence.';