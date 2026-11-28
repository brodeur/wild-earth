UniRig builds its skeleton transformer with AutoConfig.from_pretrained('facebook/opt-350m', <overrides>) and then
AutoModelForCausalLM.from_config: only the configuration of OPT-350m is used, never its weights (UniRig's own
checkpoint supplies every weight). The facebook/opt-350m repository on Hugging Face is under Meta's OPT licence
(non-commercial), so nothing was downloaded from it. config.json here was written by hand with the architecture
values of OPT-350m (24 layers, hidden 1024, 16 heads, FFN 4096, ReLU); the layer count, hidden size and FFN size
were checked against the tensor shapes in UniRig's checkpoint. UniRig's model config overrides vocab_size,
n_positions, max_position_embeddings, hidden_size, word_embed_proj_dim and do_layer_norm_before on top of it.
