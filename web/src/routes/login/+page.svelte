<script lang="ts">
  import AuthForm from '#lib/AuthForm.svelte';
  let { data } = $props();
</script>

<svelte:head><title>Log in | Trivium</title></svelte:head>
<AuthForm mode="login" next={data.next} />
